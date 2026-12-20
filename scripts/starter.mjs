#!/usr/bin/env node
// Generates templates/starter: templates/blank as a ready-to-deploy project, for the "Deploy to Cloudflare"
// button. Cloudflare copies that folder into the visitor's own repository, builds it and deploys it, so it
// can't have placeholders, needs a lockfile and its first migration, and must use published packages.
//
//   node scripts/starter.mjs [--version 0.2.0] [--out templates/starter] [--packages <dir of tarballs>]
//
// Run it after a release (release.yml does), never before: the button serves whatever is on `main`.
// `--packages` installs packed packages instead of npm's, to test a version that isn't released yet.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const NAME = 'kitcms-starter';
const REPO = 'https://github.com/Norden-Tenzin/kitcms';
const BUTTON = `[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=${REPO}/tree/main/templates/starter)`;

function replaceOnce(file, from, to) {
	const text = fs.readFileSync(file, 'utf8');
	if (text.split(from).length !== 2) throw new Error(`starter: expected "${from}" once in ${file}. Did templates/blank change?`);
	fs.writeFileSync(file, text.replace(from, () => to));
}

function run(cmd, args, cwd) {
	const res = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
	if (res.status !== 0) throw new Error(`$ ${[cmd, ...args].join(' ')} (exit ${res.status})\n${res.stdout}${res.stderr}`);
}

const README = (version) => `# kitcms starter

A [kitcms](https://kitcms.dev) site on Cloudflare: an admin at \`/admin\` with pages, media and live editing.

It runs on your own Cloudflare account and uses:

- **Workers** for the site and the admin
- **D1** for content and users
- **R2** for uploaded files
- **Durable Objects** for live editing: who is online, and editing the same page together

${BUTTON}

> **Needs the Workers Paid plan.** Password hashing takes more CPU time than the Free plan allows.

## Deploy with the button

1. Click the button and sign in to Cloudflare. It copies this project into your own GitHub or GitLab account.
2. Fill in the two secrets. Make each a different random value, for example with \`openssl rand -hex 32\`:
   - \`BETTER_AUTH_SECRET\` signs sign-in sessions.
   - \`KITCMS_SETUP_TOKEN\` proves the new site is yours. **Keep a copy:** you need it in step 4.
3. Deploy. Cloudflare creates the D1 database, the R2 bucket, the Durable Object and the Worker, then sets up the tables.
4. Open \`/admin\` on your new site, enter the setup token and create your admin account.

After that the setup token does nothing, and you can delete it. Every push to your repository deploys again.

## Work on it

\`\`\`sh
pnpm install
cp .dev.vars.example .dev.vars   # then set BETTER_AUTH_SECRET to any long text
pnpm db:migrate                  # set up the local database
pnpm dev                         # http://localhost:5173/admin
\`\`\`

Your content types are in \`src/kitcms.config.ts\`. After changing them, run \`pnpm db:generate <name>\`, read the new file in \`migrations/\`, run \`pnpm db:migrate\`, and commit it. The next deploy applies it to the live database.

[Documentation](https://kitcms.dev/docs) · made with kitcms ${version}
`;

/** Writes the project to `out`, without installing. */
function writeStarter(out, version, specOf = () => `^${version}`) {
	const blank = path.join(ROOT, 'templates/blank');
	const skip = new Set(['node_modules', '.svelte-kit', '.wrangler', 'dist', 'README.md']);
	const copy = (from, to) => {
		fs.mkdirSync(to, { recursive: true });
		for (const e of fs.readdirSync(from, { withFileTypes: true })) {
			if (skip.has(e.name)) continue;
			const target = path.join(to, e.name === '_gitignore' ? '.gitignore' : e.name);
			if (e.isDirectory()) copy(path.join(from, e.name), target);
			else {
				const text = fs.readFileSync(path.join(from, e.name), 'utf8');
				fs.writeFileSync(
					target,
					text
						.replaceAll('__APP_NAME__', NAME)
						.replaceAll('__DB_NAME__', NAME)
						.replaceAll('__BUCKET_NAME__', NAME)
						// Cloudflare puts the id of the database it creates here.
						.replaceAll('__DB_ID__', '00000000-0000-0000-0000-000000000000'),
				);
			}
		}
	};
	copy(blank, out);

	const root = readJson(path.join(ROOT, 'package.json'));
	const file = path.join(out, 'package.json');
	const pkg = readJson(file);
	for (const name of Object.keys(pkg.dependencies)) if (name.startsWith('@kitcms/')) pkg.dependencies[name] = specOf(name);
	pkg.packageManager = root.packageManager;
	pkg.engines = root.engines;
	// Cloudflare runs `build` first, so it builds twice there. On your own computer this is the only build.
	pkg.scripts.deploy = 'pnpm build && kitcms migrate --remote && wrangler deploy';
	pkg.cloudflare = {
		bindings: {
			BETTER_AUTH_SECRET: { description: 'Signs sign-in sessions. Use a random value of 32 characters or more, for example from `openssl rand -hex 32`.' },
			KITCMS_SETUP_TOKEN: {
				description: 'Proves that this site is yours. Choose a random value of 16 characters or more and **keep a copy**: `/admin` asks for it once, when you create your account.',
			},
			DB: { description: 'Your content and users.' },
			BUCKET: { description: 'Uploaded images and files.' },
			KITCMS_LIVE: { description: 'Shows who is online in the admin, and lets people edit together.' },
		},
	};
	fs.writeFileSync(file, `${JSON.stringify(pkg, null, '\t')}\n`);

	// New kitcms releases are installable at once; pnpm otherwise waits a day.
	fs.appendFileSync(path.join(out, 'pnpm-workspace.yaml'), "minimumReleaseAgeExclude:\n  - '@kitcms/*'\n");
	fs.writeFileSync(path.join(out, '.node-version'), '24\n');
	fs.writeFileSync(path.join(out, '.dev.vars.example'), 'BETTER_AUTH_SECRET=\nKITCMS_SETUP_TOKEN=\n');
	replaceOnce(path.join(out, 'src/kitcms.config.ts'), `admin: { title: '${NAME}' },`, "// The first admin needs the KITCMS_SETUP_TOKEN secret, so nobody else can claim a new site.\n\tadmin: { title: 'My site', requireSetupToken: true },");
	replaceOnce(path.join(out, 'src/routes/+page.svelte'), `<h1>${NAME}</h1>`, '<h1>My site</h1>');
	fs.writeFileSync(path.join(out, 'README.md'), README(version));

	const left = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /__[A-Z_]+__/.test(fs.readFileSync(path.join(e.parentPath, e.name), 'utf8')));
	if (left.length > 0) throw new Error(`starter: placeholders left in ${left.map((e) => e.name).join(', ')}`);
}

function main() {
	const arg = (name) => {
		const i = process.argv.indexOf(`--${name}`);
		return i < 0 ? undefined : process.argv[i + 1];
	};
	const version = arg('version') ?? readJson(path.join(ROOT, 'packages/core/package.json')).version;
	const out = path.resolve(arg('out') ?? path.join(ROOT, 'templates/starter'));
	const tarballs = arg('packages') && path.resolve(arg('packages'));
	const tarball = (name) => `file:${path.join(tarballs, `${name.slice(1).replace('/', '-')}-${version}.tgz`)}`;

	// Built outside the repository: inside it, pnpm would use this workspace.
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kitcms-starter-'));
	try {
		const app = path.join(tmp, 'starter');
		writeStarter(app, version, tarballs ? tarball : undefined);
		if (tarballs) {
			const names = fs.readdirSync(path.join(ROOT, 'packages')).map((d) => readJson(path.join(ROOT, 'packages', d, 'package.json')).name).filter((n) => n.startsWith('@kitcms/'));
			fs.appendFileSync(path.join(app, 'pnpm-workspace.yaml'), `overrides:\n${names.map((n) => `  '${n}': '${tarball(n)}'\n`).join('')}`);
		}
		run('pnpm', ['install', '--no-frozen-lockfile'], app);
		run('pnpm', ['db:generate', 'init'], app);
		for (const dir of ['node_modules', '.svelte-kit', '.wrangler']) fs.rmSync(path.join(app, dir), { recursive: true, force: true });
		// The same tables: keep the committed migration, whose snapshot has a random id.
		const same = (f) => fs.existsSync(path.join(out, f)) && fs.readFileSync(path.join(out, f), 'utf8') === fs.readFileSync(path.join(app, f), 'utf8');
		if (same('drizzle/schema.ts')) fs.cpSync(path.join(out, 'migrations'), path.join(tmp, 'migrations'), { recursive: true });
		if (fs.existsSync(path.join(tmp, 'migrations'))) {
			fs.rmSync(path.join(app, 'migrations'), { recursive: true });
			fs.cpSync(path.join(tmp, 'migrations'), path.join(app, 'migrations'), { recursive: true });
		}
		fs.rmSync(out, { recursive: true, force: true });
		fs.cpSync(app, out, { recursive: true });
		console.log(`wrote ${path.relative(process.cwd(), out) || out} with kitcms ${version}`);
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
}

main();
