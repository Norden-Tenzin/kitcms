/// <reference types="node" />
// Node only (build tooling). Command implementations.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { generateDrizzleSchema } from '../schema/codegen';
import { toTableSpecs } from '../schema/tables';
import { generateTypes } from './generate-types';
import { findD1Binding, isNoSchemaChanges, normalizeDir } from './args';
import { CliError, loadConfig } from './load-config';
import { hasUnsafeRebuild, protectMigration, type Snapshot } from './protect';

export interface Ctx {
	root: string;
	configOption: string | undefined;
	remote: boolean;
	/** `seed`: the seed file (default `src/kitcms.seed.ts`). */
	seed?: string;
	log: (msg: string) => void;
}

const SCHEMA_FILE = 'drizzle/schema.ts';
const MIGRATIONS_DIR = 'migrations';

export async function generateSchema(ctx: Ctx): Promise<{ file: string; changed: boolean }> {
	const { config } = await loadConfig(ctx.root, ctx.configOption);
	const src = generateDrizzleSchema(toTableSpecs(config));
	const file = path.join(ctx.root, SCHEMA_FILE);
	const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
	const changed = prev !== src;
	if (changed) {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, src);
	}
	ctx.log(changed ? `wrote ${SCHEMA_FILE}` : `${SCHEMA_FILE} is up to date`);
	return { file, changed };
}

const TYPES_FILE = 'kitcms-types.d.ts';

export async function generateTypesFile(ctx: Ctx, out?: string): Promise<{ file: string; changed: boolean }> {
	const { config } = await loadConfig(ctx.root, ctx.configOption);
	const src = generateTypes(config);
	const file = path.resolve(ctx.root, out ?? TYPES_FILE);
	const rel = path.relative(ctx.root, file) || TYPES_FILE;
	const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
	const changed = prev !== src;
	if (changed) {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, src);
	}
	ctx.log(changed ? `wrote ${rel}` : `${rel} is up to date`);
	return { file, changed };
}

function resolveDrizzleKitBin(): string {
	const require = createRequire(import.meta.url);
	// `drizzle-kit/package.json` is not exported, so resolve the entry and walk up to its package root.
	let dir = path.dirname(require.resolve('drizzle-kit'));
	while (!fs.existsSync(path.join(dir, 'package.json')) || JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name !== 'drizzle-kit') {
		const parent = path.dirname(dir);
		if (parent === dir) throw new CliError('could not locate drizzle-kit');
		dir = parent;
	}
	const pkgPath = path.join(dir, 'package.json');
	const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { bin?: string | Record<string, string> };
	const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.['drizzle-kit'];
	if (!bin) throw new CliError('could not locate the drizzle-kit binary');
	return path.resolve(path.dirname(pkgPath), bin);
}

/**
 * drizzle/schema.ts imports `drizzle-orm`, which apps may not depend on directly (pnpm is strict).
 * Point CJS resolution at the copy shipped with @kitcms/core as a fallback.
 */
function drizzleOrmNodePath(): string {
	const require = createRequire(import.meta.url);
	let dir = path.dirname(require.resolve('drizzle-orm'));
	while (path.basename(dir) !== 'drizzle-orm') dir = path.dirname(dir);
	const extra = path.dirname(dir);
	return [extra, process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
}

function listMigrations(root: string): string[] {
	const dir = path.join(root, MIGRATIONS_DIR);
	return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')) : [];
}

export async function migrateCreate(ctx: Ctx, name: string | undefined): Promise<void> {
	if (!name) throw new CliError('migrate:create needs a name, e.g. `kitcms migrate:create init`');
	await generateSchema(ctx);
	const many = await manyColumns(ctx);
	const before = new Set(listMigrations(ctx.root));
	const res = spawnSync(
		process.execPath,
		[resolveDrizzleKitBin(), 'generate', '--dialect', 'sqlite', '--schema', './drizzle/schema.ts', '--out', `./${MIGRATIONS_DIR}`, '--name', name],
		{ cwd: ctx.root, encoding: 'utf8', env: { ...process.env, NODE_PATH: drizzleOrmNodePath() } },
	);
	const output = `${res.stdout ?? ''}${res.stderr ?? ''}`;
	if (res.error) throw new CliError(`failed to run drizzle-kit: ${res.error.message}`);
	if (res.status !== 0) throw new CliError(`drizzle-kit generate failed (exit ${res.status}):\n${output.trim()}`);
	if (isNoSchemaChanges(output)) {
		ctx.log('No schema changes, nothing to migrate.');
		return;
	}
	const created = listMigrations(ctx.root).filter((f) => !before.has(f));
	if (created.length === 0) {
		// drizzle-kit can print an error and still exit 0.
		throw new CliError(`drizzle-kit produced no migration:\n${output.trim()}`);
	}
	for (const f of created) {
		try {
			protectFile(ctx.root, f, many);
		} catch (e) {
			removeMigration(ctx.root, f);
			throw new CliError(`no migration was created: ${(e as Error).message}`);
		}
		ctx.log(`created ${MIGRATIONS_DIR}/${f}`);
	}
	ctx.log('Review the SQL before applying it: column/table renames appear as drop + add and would lose data.');
}

const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
interface Journal {
	entries: { idx: number; tag: string }[];
}
const metaFile = (root: string, name: string) => path.join(root, MIGRATIONS_DIR, 'meta', name);
const snapshotFile = (root: string, tag: string) => metaFile(root, `${tag.split('_')[0]}_snapshot.json`);

/** `table.column` of every `hasMany` relationship or upload that has its own column. */
async function manyColumns(ctx: Ctx): Promise<Set<string>> {
	const { config } = await loadConfig(ctx.root, ctx.configOption);
	return new Set(
		[...config.collections, ...config.globals].flatMap((c) =>
			c.fields.filter((f) => (f.type === 'relationship' || f.type === 'upload') && f.hasMany).map((f) => `${c.slug}.${f.name}`),
		),
	);
}

/** Rewrites one migration file so table rebuilds keep their linked rows (./protect.ts). Returns whether it changed. */
function protectFile(root: string, file: string, many: ReadonlySet<string>): boolean {
	const { entries } = readJson<Journal>(metaFile(root, '_journal.json'));
	const at = entries.findIndex((e) => `${e.tag}.sql` === file);
	if (at < 1) return false; // the first migration only creates tables
	const full = path.join(root, MIGRATIONS_DIR, file);
	const sql = fs.readFileSync(full, 'utf8');
	const out = protectMigration(sql, readJson<Snapshot>(snapshotFile(root, entries[at - 1]!.tag)), readJson<Snapshot>(snapshotFile(root, entries[at]!.tag)), many);
	if (out === sql) return false;
	fs.writeFileSync(full, out);
	return true;
}

/** Takes back a migration drizzle-kit just created: the SQL, its snapshot and its journal entry. */
function removeMigration(root: string, file: string): void {
	const journalPath = metaFile(root, '_journal.json');
	const journal = readJson<Journal>(journalPath);
	const tag = file.replace(/\.sql$/, '');
	fs.rmSync(path.join(root, MIGRATIONS_DIR, file), { force: true });
	fs.rmSync(snapshotFile(root, tag), { force: true });
	journal.entries = journal.entries.filter((e) => e.tag !== tag);
	fs.writeFileSync(journalPath, JSON.stringify(journal, null, 2));
}

/** `migrate:protect`: rewrites older migrations, made before kitcms did this itself. */
export async function migrateProtect(ctx: Ctx): Promise<void> {
	const unsafe = unsafeMigrations(ctx.root);
	const many = await manyColumns(ctx);
	for (const f of unsafe) {
		if (!protectFile(ctx.root, f, many)) throw new CliError(`${MIGRATIONS_DIR}/${f} could not be protected: it is not in migrations/meta/_journal.json.`);
		ctx.log(`protected ${MIGRATIONS_DIR}/${f}`);
	}
	if (unsafe.length === 0) ctx.log('All migrations are safe.');
}

const unsafeMigrations = (root: string): string[] =>
	listMigrations(root).filter((f) => hasUnsafeRebuild(fs.readFileSync(path.join(root, MIGRATIONS_DIR, f), 'utf8')));

/** Refuses to apply a migration that would wipe rows linked to a rebuilt table. Already applied ones don't matter. */
async function assertSafeToApply(ctx: Ctx): Promise<void> {
	const unsafe = unsafeMigrations(ctx.root);
	if (unsafe.length === 0) return;
	const { config } = await loadConfig(ctx.root, ctx.configOption);
	const w = resolveWrangler(ctx.root);
	const res = spawnSync(w.cmd, [...w.args, 'd1', 'migrations', 'list', config.bindings.db, ctx.remote ? '--remote' : '--local'], { cwd: ctx.root, encoding: 'utf8' });
	if (res.error || res.status !== 0) {
		throw new CliError(`could not check which migrations are pending:\n${res.error?.message ?? `${res.stdout}${res.stderr}`.trim()}`);
	}
	const pending = unsafe.filter((f) => res.stdout.includes(f));
	if (pending.length > 0) {
		throw new CliError(
			`refusing to migrate: ${pending.join(', ')} rebuilds a table, which on D1 also deletes the rows linked to it (passwords, sessions, versions) and clears relationships. Run \`kitcms migrate:protect\` to make it safe, review the SQL, then migrate again.`,
		);
	}
}

function resolveWrangler(root: string): { cmd: string; args: string[] } {
	let dir = root;
	for (;;) {
		const bin = path.join(dir, 'node_modules', '.bin', 'wrangler');
		if (fs.existsSync(bin)) return { cmd: bin, args: [] };
		const parent = path.dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return { cmd: 'npx', args: ['wrangler'] };
}

async function runWrangler(ctx: Ctx, sub: 'apply' | 'list'): Promise<void> {
	const { config } = await loadConfig(ctx.root, ctx.configOption);
	const w = resolveWrangler(ctx.root);
	const args = [...w.args, 'd1', 'migrations', sub, config.bindings.db, ctx.remote ? '--remote' : '--local'];
	ctx.log(`> wrangler ${args.slice(w.args.length).join(' ')}`);
	const code = await new Promise<number>((resolve, reject) => {
		const child = spawn(w.cmd, args, { cwd: ctx.root, stdio: 'inherit' });
		child.on('error', reject);
		child.on('close', (c) => resolve(c ?? 1));
	});
	if (code !== 0) throw new CliError(`wrangler exited with code ${code}`);
}

export async function migrate(ctx: Ctx): Promise<void> {
	await assertSafeToApply(ctx);
	await runWrangler(ctx, 'apply');
}
export const migrateStatus = (ctx: Ctx) => runWrangler(ctx, 'list');

const WRANGLER_FILES = ['wrangler.jsonc', 'wrangler.json', 'wrangler.toml'];

export async function info(ctx: Ctx, version: string): Promise<void> {
	const { path: configPath, config } = await loadConfig(ctx.root, ctx.configOption);
	ctx.log(`kitcms ${version}`);
	ctx.log(`config: ${path.relative(ctx.root, configPath) || configPath}`);
	ctx.log('collections:');
	for (const c of config.collections) ctx.log(`  ${c.slug} (${c.fields.length} fields)${c.slug === config.authCollection ? ' [auth]' : ''}`);
	ctx.log(`auth collection: ${config.authCollection}`);
	ctx.log(`bindings: db=${config.bindings.db}, bucket=${config.bindings.bucket}`);

	const file = WRANGLER_FILES.find((f) => fs.existsSync(path.join(ctx.root, f)));
	if (!file) return ctx.log('wrangler config: not found');
	const d1 = findD1Binding(file, fs.readFileSync(path.join(ctx.root, file), 'utf8'), config.bindings.db);
	if (d1.status === 'skipped') return ctx.log(`wrangler config: ${file} (check skipped: ${d1.reason})`);
	if (d1.status === 'no-binding') return ctx.log(`wrangler config: ${file}: WARNING no d1_databases entry with binding "${config.bindings.db}"`);
	const ok = normalizeDir(d1.migrationsDir) === MIGRATIONS_DIR;
	ctx.log(`wrangler config: ${file}, D1 migrations_dir "${d1.migrationsDir}" ${ok ? 'OK' : `WARNING: kitcms writes to "${MIGRATIONS_DIR}"; set migrations_dir to "${MIGRATIONS_DIR}"`}`);
}
