import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';
import { createLocalApi } from '../api/local';
import type { Cms } from '../api/types';
import { createTestDb, type TestDb } from '../../test/d1';
import { collection } from '../config/collection';
import { fields as f } from '../config/fields';
import { sanitizeConfig } from '../config/sanitize';
import type { SanitizedConfig } from '../config/sanitized';
import { createD1Adapter } from '../db/d1';
import { getTables } from '../schema/drizzle';
import { hasUnsafeRebuild, protectMigration, type Snapshot } from './protect';

const dbs: TestDb[] = [];
afterEach(async () => {
	for (const db of dbs.splice(0)) await db.dispose();
});

const kit = createRequire(import.meta.url)('drizzle-kit/api') as typeof import('drizzle-kit/api');

async function migration(a: SanitizedConfig, b: SanitizedConfig, many?: ReadonlySet<string>) {
	const prev = await kit.generateSQLiteDrizzleJson(getTables(a));
	const next = await kit.generateSQLiteDrizzleJson(getTables(b), prev.id);
	const raw = (await kit.generateSQLiteMigration(prev, next)).join('\n--> statement-breakpoint\n');
	return { raw, safe: () => protectMigration(raw, prev as unknown as Snapshot, next as unknown as Snapshot, many) };
}

/** As wrangler applies a file: every statement in one batch (one transaction). */
async function apply(d1: D1Database, sql: string) {
	const stmts = sql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean);
	await d1.batch(stmts.map((s) => d1.prepare(s)));
}

const all = async (d1: D1Database, sql: string) => (await d1.prepare(sql).all()).results;

const config = (v: 1 | 2) =>
	sanitizeConfig({
		collections: [
			collection({ slug: 'users', auth: true, fields: { newsletter: f.checkbox({ defaultValue: v === 2 }) } }),
			collection({ slug: 'media', upload: true, fields: { featured: f.checkbox({ defaultValue: v === 2 }) } }),
			collection({
				slug: 'posts',
				versions: v === 2 ? { drafts: true } : true,
				fields: {
					title: f.text(),
					pinned: f.checkbox({ defaultValue: v === 2 }),
					cover: f.upload({ relationTo: 'media' }),
					parent: f.relationship({ relationTo: 'posts' }),
					...(v === 2 ? { subtitle: f.text() } : {}),
				},
			}),
			collection({ slug: 'notes', fields: { post: f.relationship({ relationTo: 'posts' }) } }),
		],
	});

async function seeded(): Promise<D1Database> {
	const db = await createTestDb(config(1));
	dbs.push(db);
	await db.d1.batch(
		[
			`INSERT INTO users(id,createdAt,updatedAt,email,role) VALUES('U1',1,1,'a@x.co','admin')`,
			`INSERT INTO auth_accounts(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES('AC1','U1','credential','U1','HASH',1,1)`,
			`INSERT INTO auth_sessions(id,expiresAt,token,createdAt,updatedAt,userId) VALUES('S1',9,'tok',1,1,'U1')`,
			`INSERT INTO media(id,createdAt,updatedAt,key) VALUES('M1',1,1,'k1'),('M2',1,1,'k2')`,
			`INSERT INTO posts(id,createdAt,updatedAt,title,cover) VALUES('P1',1,1,'one','M1')`,
			`INSERT INTO posts(id,createdAt,updatedAt,title,cover,parent) VALUES('P2',1,1,'two','M2','P1'),('P3',1,1,'three',NULL,NULL)`,
			`INSERT INTO posts_versions(id,parent,version,latest,createdAt,updatedAt) VALUES('V1','P1','{"title":"old"}',0,1,1),('V2','P1','{"title":"one"}',1,2,2)`,
			`INSERT INTO notes(id,createdAt,updatedAt,post) VALUES('N1',1,1,'P2')`,
		].map((s) => db.d1.prepare(s)),
	);
	return db.d1;
}

describe('protectMigration', () => {
	it('keeps passwords, sessions, versions and relationships when their tables are rebuilt', async () => {
		const d1 = await seeded();
		const { raw, safe } = await migration(config(1), config(2));
		expect(hasUnsafeRebuild(raw)).toBe(true);
		const sql = safe();
		expect(hasUnsafeRebuild(sql)).toBe(false);
		await apply(d1, sql);

		expect(await all(d1, 'SELECT id, userId, password FROM auth_accounts')).toEqual([{ id: 'AC1', userId: 'U1', password: 'HASH' }]);
		expect(await all(d1, 'SELECT id, token FROM auth_sessions')).toEqual([{ id: 'S1', token: 'tok' }]);
		// The new `subtitle` is empty, not the text "subtitle"; drafts start as published.
		expect(await all(d1, 'SELECT id, title, subtitle, cover, parent, _status FROM posts ORDER BY id')).toEqual([
			{ id: 'P1', title: 'one', subtitle: null, cover: 'M1', parent: null, _status: 'published' },
			{ id: 'P2', title: 'two', subtitle: null, cover: 'M2', parent: 'P1', _status: 'published' },
			{ id: 'P3', title: 'three', subtitle: null, cover: null, parent: null, _status: 'published' },
		]);
		expect(await all(d1, 'SELECT id, parent, version, latest, _status FROM posts_versions ORDER BY id')).toEqual([
			{ id: 'V1', parent: 'P1', version: '{"title":"old"}', latest: 0, _status: 'published' },
			{ id: 'V2', parent: 'P1', version: '{"title":"one"}', latest: 1, _status: 'published' },
		]);
		expect(await all(d1, 'SELECT post FROM notes')).toEqual([{ post: 'P2' }]);
		// Nothing left behind, links intact, and the links still work.
		expect(await all(d1, `SELECT name FROM sqlite_master WHERE name LIKE '\\_\\_%' ESCAPE '\\'`)).toEqual([]);
		expect(await all(d1, 'PRAGMA foreign_key_check')).toEqual([]);
		await d1.prepare(`DELETE FROM users WHERE id = 'U1'`).run();
		expect(await all(d1, 'SELECT id FROM auth_accounts')).toEqual([]);
	}, 60_000);

	it('control: the raw rebuild loses the linked rows on D1', async () => {
		const only = (v: boolean) =>
			sanitizeConfig({ collections: [collection({ slug: 'users', auth: true, fields: { newsletter: f.checkbox({ defaultValue: v }) } })] });
		const db = await createTestDb(only(false));
		dbs.push(db);
		await db.d1.prepare(`INSERT INTO users(id,createdAt,updatedAt) VALUES('U1',1,1)`).run();
		await db.d1.prepare(`INSERT INTO auth_accounts(id,accountId,providerId,userId,createdAt,updatedAt) VALUES('AC1','U1','credential','U1',1,1)`).run();
		await apply(db.d1, (await migration(only(false), only(true))).raw);
		expect(await all(db.d1, 'SELECT id FROM auth_accounts')).toEqual([]);
	}, 60_000);

	it('turns drafts on for a collection with versions, without a rebuild', async () => {
		const cfg = (drafts: boolean) =>
			sanitizeConfig({ collections: [collection({ slug: 'posts', versions: drafts ? { drafts: true } : true, fields: { title: f.text() } })] });
		const db = await createTestDb(cfg(false));
		dbs.push(db);
		await db.d1.prepare(`INSERT INTO posts(id,createdAt,updatedAt) VALUES('P1',1,1)`).run();
		await db.d1.prepare(`INSERT INTO posts_versions(id,parent,version,createdAt,updatedAt) VALUES('V1','P1','{}',1,1)`).run();
		const { raw, safe } = await migration(cfg(false), cfg(true));
		await expect(apply(db.d1, raw)).rejects.toThrow(/NOT NULL/);
		await apply(db.d1, safe());
		expect(await all(db.d1, 'SELECT _status FROM posts_versions')).toEqual([{ _status: 'published' }]);
	}, 60_000);

	it('leaves ordinary migrations alone, is idempotent, and refuses a rename mixed with a rebuild', async () => {
		const cfg = (extra: boolean) => sanitizeConfig({ collections: [collection({ slug: 'posts', fields: { title: f.text(), ...(extra ? { more: f.text() } : {}) } })] });
		const add = await migration(cfg(false), cfg(true));
		expect(add.safe()).toBe(add.raw);
		const empty: Snapshot = { tables: {} };
		const once = (await migration(config(1), config(2))).safe();
		expect(protectMigration(once, empty, empty)).toBe(once);
		const mixed = 'ALTER TABLE `posts` RENAME COLUMN `a` TO `b`;\n--> statement-breakpoint\nALTER TABLE `__new_users` RENAME TO `users`;';
		expect(() => protectMigration(mixed, empty, empty)).toThrow(/own migration/);
	}, 60_000);

	const relations = (many: boolean) =>
		sanitizeConfig({
			collections: [
				collection({ slug: 'users', auth: true, fields: { favourite: f.relationship({ relationTo: 'posts', hasMany: many }) } }),
				collection({ slug: 'posts', versions: { drafts: true }, fields: { title: f.text(), cover: f.upload({ relationTo: 'media', hasMany: many }), parent: f.relationship({ relationTo: 'posts' }), seo: f.group({ fields: { image: f.upload({ relationTo: 'media', hasMany: many }) } }) } }),
				collection({ slug: 'media', upload: true, fields: {} }),
			],
		});
	const MANY = new Set(['users.favourite', 'posts.cover']);

	it('turns single relationships into lists and keeps every value', async () => {
		const db = await createTestDb(relations(false));
		dbs.push(db);
		const { d1 } = db;
		await d1.batch(
			[
				`INSERT INTO media(id,createdAt,updatedAt,key) VALUES('M1',1,1,'k1')`,
				`INSERT INTO posts(id,createdAt,updatedAt,title,cover,seo) VALUES('P1',1,1,'one','M1','{"image":"M1"}')`,
				`INSERT INTO posts(id,createdAt,updatedAt,title,parent) VALUES('P2',1,1,'two','P1')`,
				`INSERT INTO posts_versions(id,parent,version,latest,_status,createdAt,updatedAt) VALUES('V1','P1','{"title":"draft","cover":"M1","seo":{"image":"M1"}}',1,'draft',2,2)`,
				`INSERT INTO users(id,createdAt,updatedAt,email,role,favourite) VALUES('U1',1,1,'a@x.co','admin','P1')`,
				`INSERT INTO auth_accounts(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES('AC1','U1','credential','U1','HASH',1,1)`,
				`INSERT INTO _refs(fromCollection,fromId,path,toCollection,toId) VALUES('posts','P1','cover','media','M1')`,
			].map((s) => d1.prepare(s)),
		);
		await apply(d1, (await migration(relations(false), relations(true), MANY)).safe());

		expect(await all(d1, 'SELECT id, cover, parent FROM posts ORDER BY id')).toEqual([
			{ id: 'P1', cover: '["M1"]', parent: null },
			{ id: 'P2', cover: null, parent: 'P1' },
		]);
		expect(await all(d1, 'SELECT favourite FROM users')).toEqual([{ favourite: '["P1"]' }]);
		expect(await all(d1, 'SELECT password FROM auth_accounts')).toEqual([{ password: 'HASH' }]);

		const cms = createLocalApi({ config: relations(true), db: createD1Adapter(relations(true), d1), overrideAccess: true } as never) as unknown as Cms;
		const live = (await cms.findByID('posts' as never, 'P1', { depth: 0, overrideAccess: true } as never)) as unknown as Record<string, unknown>;
		expect(live).toMatchObject({ cover: ['M1'], seo: { image: ['M1'] } });
		const draft = (await cms.findByID('posts' as never, 'P1', { depth: 0, draft: true, overrideAccess: true } as never)) as unknown as Record<string, unknown>;
		expect(draft).toMatchObject({ title: 'draft', cover: ['M1'], seo: { image: ['M1'] } });
		// Still found by its relationship.
		const found = await cms.find('posts' as never, { where: { cover: { contains: 'M1' } }, overrideAccess: true } as never);
		expect(found.totalDocs).toBe(1);
	}, 60_000);

	it('refuses to turn a list into a single relationship', async () => {
		const { safe } = await migration(relations(true), relations(false));
		expect(safe).toThrow(/would lose all but one/);
	}, 60_000);
});
