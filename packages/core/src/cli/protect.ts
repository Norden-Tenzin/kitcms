// Makes drizzle-kit's SQLite table rebuilds safe on D1. Pure (no Node APIs).
//
// SQLite can't change a column's type or default in place, so drizzle-kit rebuilds the table: create
// `__new_T`, copy the rows, DROP `T`, rename. D1 always enforces foreign keys (`PRAGMA foreign_keys=OFF`
// does nothing inside a migration), and dropping a table counts as deleting its rows. So every
// `ON DELETE CASCADE` row (passwords, sessions, versions) is deleted and every `ON DELETE SET NULL`
// column (relationships, uploads) is cleared, while the migration reports success.
//
// `protectMigration` copies those linked rows aside before the rebuild and puts them back at the end.

/** The parts of a drizzle-kit `meta/NNNN_snapshot.json` used here. */
export interface Snapshot {
	tables: Record<
		string,
		{
			name: string;
			columns: Record<string, { name: string; notNull?: boolean; default?: unknown }>;
			foreignKeys: Record<string, { tableFrom: string; tableTo: string; columnsFrom: string[]; onDelete?: string }>;
		}
	>;
}

const BREAK = '--> statement-breakpoint';
/** First line of a migration whose rebuilds keep their linked rows. */
export const PROTECTED_MARK = '-- kitcms: linked rows are kept across table rebuilds';
const KEEP = '__keep_';

const q = (name: string) => `\`${name.replace(/`/g, '``')}\``;
const list = (names: string[]) => names.map(q).join(', ');

function rebuiltTables(sql: string): string[] {
	return [...sql.matchAll(/ALTER TABLE `__new_([^`]+)` RENAME TO `([^`]+)`/g)].filter((m) => m[1] === m[2]).map((m) => m[2]!);
}

/** True when the migration rebuilds a table and was not protected. */
export function hasUnsafeRebuild(sql: string): boolean {
	return rebuiltTables(sql).length > 0 && !sql.includes(PROTECTED_MARK);
}

/** The value old rows get in a required column that has no default: only the versions' `_status` (§13.4). */
function backfill(table: string, column: string): string | null {
	return column === '_status' && table.endsWith('_versions') ? "'published'" : null;
}

/**
 * Rewrites a generated migration so nothing linked to a rebuilt table is lost. `prev` and `next` are the
 * schema snapshots before and after it, and `many` the `table.column`s that are `hasMany` relationships
 * now: one that held a single id gets a list with that id. Returns `sql` unchanged when there is nothing to do. Throws when
 * the migration can't be made safe automatically.
 */
export function protectMigration(sql: string, prev: Snapshot, next: Snapshot, many: ReadonlySet<string> = new Set()): string {
	if (sql.includes(PROTECTED_MARK)) return sql;
	// A single relationship is an id with a foreign key, `hasMany` a JSON list without one.
	const linked = (s: Snapshot, table: string, column: string) =>
		Object.values(s.tables[table]?.foreignKeys ?? {}).some((fk) => fk.columnsFrom.includes(column));
	const toMany = (table: string, column: string) =>
		many.has(`${table}.${column}`) && linked(prev, table, column) && !linked(next, table, column);
	/** A column's old value in its new form. */
	const value = (table: string, column: string) =>
		toMany(table, column) ? `CASE WHEN ${q(column)} IS NULL THEN NULL ELSE json_array(${q(column)}) END` : q(column);
	for (const table of Object.values(next.tables)) {
		for (const column of Object.keys(table.columns)) {
			if (!prev.tables[table.name]?.columns[column] || linked(prev, table.name, column) || !linked(next, table.name, column)) continue;
			throw new Error(
				`"${table.name}.${column}" changes to a relationship with one document, and its stored values don't fit: a list would lose all but one. Give the new field another name, move the values over, then remove the old field.`,
			);
		}
	}
	const rebuilt = rebuiltTables(sql);
	let body = sql.split(BREAK).map((s) => s.trim()).filter(Boolean);

	// Turning drafts on for a collection that has versions adds a required column without a default,
	// which SQLite refuses as soon as the table has rows.
	body = body.map((s) =>
		s.replace(/^ALTER TABLE `([^`]+_versions)` ADD `_status` text NOT NULL;?$/, (_m, t: string) =>
			`ALTER TABLE ${q(t)} ADD \`_status\` text DEFAULT 'published' NOT NULL;`),
	);
	if (rebuilt.length === 0) {
		const out = body.join(`\n${BREAK}\n`);
		return out === sql.split(BREAK).map((s) => s.trim()).filter(Boolean).join(`\n${BREAK}\n`) ? sql : `${out}\n`;
	}

	const renames = body.some((s) => /^ALTER TABLE .* RENAME (COLUMN|TO) /s.test(s) && !s.includes('`__new_'));
	if (renames) {
		throw new Error('this change both renames something and rebuilds a table, which can lose linked data. Make the rename its own migration, then create this one.');
	}

	// The copy step selects every column of the NEW table; leave out those the old one doesn't have.
	const added = new Set<string>();
	body = body.map((s) => {
		const add = /^ALTER TABLE `([^`]+)` ADD (?:COLUMN )?`([^`]+)`/.exec(s);
		if (add) added.add(`${add[1]}.${add[2]}`);
		const m = /^INSERT INTO `__new_([^`]+)`\s*\(([\s\S]*?)\)\s*SELECT [\s\S]* FROM `([^`]+)`;?$/.exec(s);
		if (!m || m[1] !== m[3]) return s;
		const table = m[1]!;
		const into: string[] = [];
		const from: string[] = [];
		for (const name of [...m[2]!.matchAll(/["`]([^"`]+)["`]/g)].map((c) => c[1]!)) {
			const fill = backfill(table, name);
			const exists = prev.tables[table]?.columns[name] !== undefined || added.has(`${table}.${name}`);
			if (!exists && fill === null) continue;
			into.push(name);
			from.push(exists ? value(table, name) : fill!);
		}
		return `INSERT INTO ${q(`__new_${table}`)} (${list(into)}) SELECT ${from.join(', ')} FROM ${q(table)};`;
	});

	// What the drops take with them. Cascades can reach further (a deleted row's own links), so the
	// tables that lose rows are followed too.
	const losing = [...rebuilt];
	const wholeRows = new Set<string>();
	const columns = new Map<string, Set<string>>();
	for (let i = 0; i < losing.length; i++) {
		for (const table of Object.values(prev.tables)) {
			const after = next.tables[table.name];
			if (!after) continue; // removed on purpose in the same migration
			for (const fk of Object.values(table.foreignKeys)) {
				if (fk.tableTo !== losing[i]) continue;
				if (fk.onDelete === 'cascade') {
					if (table.name === losing[i] || wholeRows.has(table.name)) continue;
					wholeRows.add(table.name);
					if (!losing.includes(table.name)) losing.push(table.name);
				} else if (fk.onDelete === 'set null') {
					const column = fk.columnsFrom[0]!;
					const target = Object.values(after.foreignKeys).find((x) => x.columnsFrom.includes(column))?.tableTo;
					// Column removed, or now pointing at another collection: the old ids mean nothing there.
					if (!after.columns[column] || (target !== undefined && target !== fk.tableTo)) continue;
					if (!columns.has(table.name)) columns.set(table.name, new Set());
					columns.get(table.name)!.add(column);
				}
			}
		}
	}

	const before: string[] = [];
	const afterAll: string[] = [];
	const cleanup: string[] = [];
	const keep = (name: string, select: string) => {
		before.push(`DROP TABLE IF EXISTS ${q(name)};`, `CREATE TABLE ${q(name)} AS ${select};`);
		cleanup.push(`DROP TABLE ${q(name)};`);
	};
	for (const table of wholeRows) {
		const old = prev.tables[table]!.columns;
		const now = next.tables[table]!.columns;
		const names = Object.keys(now);
		const missing = names.find((c) => !old[c] && now[c]!.notNull && now[c]!.default === undefined && backfill(table, c) === null);
		if (missing) throw new Error(`"${table}.${missing}" is required and has no default, so the existing rows can't be kept.`);
		const kept = names.filter((c) => old[c] || backfill(table, c) !== null);
		keep(KEEP + table, `SELECT * FROM ${q(table)}`);
		afterAll.push(
			`INSERT INTO ${q(table)} (${list(kept)}) SELECT ${kept.map((c) => (old[c] ? value(table, c) : backfill(table, c)!)).join(', ')} FROM ${q(KEEP + table)} WHERE \`id\` NOT IN (SELECT \`id\` FROM ${q(table)});`,
		);
	}
	for (const [table, names] of columns) {
		if (wholeRows.has(table)) continue; // restored with the row
		for (const column of names) {
			const name = `${KEEP}${table}_${column}`;
			keep(name, `SELECT \`id\`, ${value(table, column)} AS \`value\` FROM ${q(table)} WHERE ${q(column)} IS NOT NULL`);
			afterAll.push(
				`UPDATE ${q(table)} SET ${q(column)} = (SELECT \`value\` FROM ${q(name)} WHERE ${q(name)}.\`id\` = ${q(table)}.\`id\`) WHERE \`id\` IN (SELECT \`id\` FROM ${q(name)});`,
			);
		}
	}
	return `${PROTECTED_MARK}\n${[...before, ...body, ...afterAll, ...cleanup].join(`\n${BREAK}\n`)}\n`;
}
