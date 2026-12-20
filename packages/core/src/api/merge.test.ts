// Partial updates keep what was not sent, at every level (../fields/merge.ts), against Miniflare D1.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../../test/d1';
import { block, collection, defineConfig } from '../config/collection';
import { fields as f } from '../config/fields';
import type { KitcmsUser } from '../config/hooks';
import { sanitizeConfig } from '../config/sanitize';
import { createD1Adapter } from '../db/d1';
import { createLocalApi } from './local';
import type { Cms } from './types';

const adminOnly = { read: ({ req }: { req: { user: KitcmsUser | null } }) => req.user?.role === 'admin', update: ({ req }: { req: { user: KitcmsUser | null } }) => req.user?.role === 'admin' };
const secret = () => f.text({ access: adminOnly });
const config = sanitizeConfig(
	defineConfig({
		collections: [
			collection({
				slug: 'pages',
				versions: true,
				fields: {
					title: f.text(),
					settings: f.group({ fields: { color: f.text(), on: f.checkbox(), note: secret(), deep: f.group({ fields: { a: f.text(), note: secret() } }) } }),
					rows: f.array({ fields: { label: f.text(), note: secret() } }),
					sections: f.blocks({
						blocks: [block({ slug: 'hero', fields: { heading: f.text(), note: secret() } }), block({ slug: 'quote', fields: { text: f.text() } })],
					}),
				},
			}),
		],
	}),
);
const user = (role: string): KitcmsUser => ({ id: role, email: `${role}@x.io`, name: role, role, collection: 'users' });

type Page = { id: string; settings: Record<string, unknown>; rows: Record<string, unknown>[]; sections: Record<string, unknown>[] };
let db: TestDb;
let admin: Cms;
let editor: Cms;
beforeAll(async () => {
	db = await createTestDb(config);
	const api = (role: string) => createLocalApi({ config, db: createD1Adapter(config, db.d1), user: user(role), source: 'local' });
	admin = api('admin');
	editor = api('editor');
});
afterAll(() => db.dispose());

const seed = async () =>
	(await admin.create('pages', {
		title: 'T',
		settings: { color: 'red', on: true, note: 'S', deep: { a: '1', note: 'D' } },
		rows: [{ label: 'one', note: 'R1' }, { label: 'two', note: 'R2' }],
		sections: [{ blockType: 'hero', heading: 'H', note: 'B' }],
	} as never)) as unknown as Page;
const read = async (id: string) => (await admin.findByID('pages', id)) as unknown as Page;

describe('simultaneous updates', () => {
	it('different fields changed at the same moment are all kept', async () => {
		const { id } = await seed();
		await Promise.all([
			admin.update('pages', id, { title: 'T2' } as never),
			admin.update('pages', id, { settings: { color: 'green' } } as never),
			admin.update('pages', id, { settings: { note: 'S2' } } as never),
		]);
		const after = (await read(id)) as unknown as Record<string, unknown>;
		expect(after).toMatchObject({ title: 'T2', settings: { color: 'green', note: 'S2', on: true } });
		// Three saves after the create, each with its own version; exactly one is the latest.
		const { docs } = await admin.findVersions('pages', id);
		expect(docs).toHaveLength(4);
		expect(docs.filter((v) => v.latest)).toHaveLength(1);
	});

	it('`ifUnchangedSince` refuses a stale save and writes nothing', async () => {
		const page = await seed();
		const opened = (page as unknown as { updatedAt: string }).updatedAt;
		const mine = await admin.update('pages', page.id, { title: 'first' } as never, { ifUnchangedSince: opened });
		await expect(admin.update('pages', page.id, { title: 'stale' } as never, { ifUnchangedSince: opened })).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
		expect(await read(page.id)).toMatchObject({ title: 'first' });
		expect((await admin.findVersions('pages', page.id)).docs).toHaveLength(2);
		await admin.update('pages', page.id, { title: 'next' } as never, { ifUnchangedSince: mine.updatedAt });
		// Of two saves from the same copy, exactly one wins.
		const now = ((await read(page.id)) as unknown as { updatedAt: string }).updatedAt;
		const both = await Promise.allSettled(['a', 'b'].map((title) => admin.update('pages', page.id, { title } as never, { ifUnchangedSince: now })));
		expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		await expect(admin.update('pages', page.id, {}, { ifUnchangedSince: 'nope' })).rejects.toMatchObject({ code: 'QUERY' });
	});
});

describe('partial updates', () => {
	it('an editor saving a form without the private fields does not erase them', async () => {
		const { id } = await seed();
		const seen = (await editor.findByID('pages', id)) as unknown as Page;
		expect(seen.settings).not.toHaveProperty('note');
		await editor.update('pages', id, {
			settings: { ...seen.settings, color: 'blue' },
			rows: [...seen.rows].reverse().map((r) => ({ ...r, label: `${r.label as string}!` })),
			sections: seen.sections,
		} as never);
		const after = await read(id);
		expect(after.settings).toEqual({ color: 'blue', on: true, note: 'S', deep: { a: '1', note: 'D' } });
		expect(after.rows).toMatchObject([{ label: 'two!', note: 'R2' }, { label: 'one!', note: 'R1' }]);
		expect(after.sections).toMatchObject([{ blockType: 'hero', heading: 'H', note: 'B' }]);
	});

	it('keeps any missing nested field, clears one sent as null, and deletes rows left out', async () => {
		const { id, rows } = await seed();
		await admin.update('pages', id, { settings: { color: null }, rows: [{ id: rows[1]!.id, label: 'kept' }, { label: 'new' }] } as never);
		const after = await read(id);
		expect(after.settings).toMatchObject({ color: null, on: true, note: 'S', deep: { a: '1' } });
		expect(after.rows).toHaveLength(2);
		expect(after.rows[0]).toMatchObject({ id: rows[1]!.id, label: 'kept', note: 'R2' });
		expect(after.rows[1]).not.toHaveProperty('note');
	});

	it('clearing a whole group clears what the caller may write, and only that', async () => {
		const { id } = await seed();
		await editor.update('pages', id, { settings: null } as never);
		expect((await read(id)).settings).toEqual({ color: null, on: false, note: 'S', deep: { a: null, note: 'D' } });
		await admin.update('pages', id, { settings: null } as never);
		expect((await read(id)).settings).toMatchObject({ note: null, deep: { note: null } });
	});

	it('a row that changes block type does not inherit the old block', async () => {
		const { id, sections } = await seed();
		await admin.update('pages', id, { sections: [{ id: sections[0]!.id, blockType: 'quote', text: 'q' }] } as never);
		expect((await read(id)).sections).toEqual([{ id: sections[0]!.id, blockType: 'quote', text: 'q' }]);
	});

	it('restoring a version brings back empty nested fields, but an editor still can not clear private ones', async () => {
		const p = (await admin.create('pages', { title: 'V', settings: { on: false } } as never)) as unknown as Page;
		const v1 = (await admin.findVersions('pages', p.id)).docs[0]!;
		await admin.update('pages', p.id, { settings: { color: 'red', note: 'S' } } as never);
		await editor.restoreVersion('pages', v1.id);
		expect((await read(p.id)).settings).toMatchObject({ color: null, note: 'S' });
		await admin.restoreVersion('pages', v1.id);
		expect((await read(p.id)).settings).toMatchObject({ color: null, note: null });
	});
});

describe('fields removed from the config', () => {
	it('their old nested values are never returned', async () => {
		const { id } = await seed();
		const open = { read: () => true };
		const later = sanitizeConfig(
			defineConfig({
				collections: [
					collection({
						slug: 'pages',
						versions: true,
						access: open,
						fields: {
							title: f.text(),
							settings: f.group({ fields: { color: f.text() } }),
							rows: f.array({ fields: { label: f.text() } }),
							sections: f.blocks({ blocks: [block({ slug: 'quote', fields: { text: f.text() } })] }),
						},
					}),
				],
			}),
		);
		const anon = createLocalApi({ config: later, db: createD1Adapter(later, db.d1), user: null, source: 'local' });
		const page = (await anon.findByID('pages', id)) as unknown as Page;
		expect(page.settings).toEqual({ color: 'red' });
		expect(page.rows.map((r) => Object.keys(r))).toEqual([['id', 'label'], ['id', 'label']]);
		expect(page.sections).toEqual([{ id: expect.any(String) as string, blockType: 'hero' }]);
	});
});

describe('users', () => {
	it('emails are unique whatever their case, and the last admin stays', async () => {
		const system = { overrideAccess: true };
		const root = await admin.create('users', { email: ' Root@X.co ', name: 'R', role: 'admin' } as never, system);
		expect(root).toMatchObject({ email: 'root@x.co' });
		await expect(admin.create('users', { email: 'ROOT@x.co', name: 'R2', role: 'editor' } as never, system)).rejects.toMatchObject({ code: 'VALIDATION' });

		await expect(admin.update('users', root.id, { role: 'editor' } as never)).rejects.toMatchObject({ code: 'FORBIDDEN' });
		await expect(admin.delete('users', root.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
		expect(await admin.update('users', root.id, { name: 'Renamed', role: 'admin' } as never)).toMatchObject({ name: 'Renamed' });

		const second = await admin.create('users', { email: 'b@x.co', name: 'B', role: 'admin' } as never);
		expect(await admin.update('users', root.id, { role: 'editor' } as never)).toMatchObject({ role: 'editor' });
		await expect(admin.delete('users', second.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
		await admin.delete('users', root.id);
	});
});

describe('limits of D1', () => {
	it('too many conditions is the caller\'s error, not a crash', async () => {
		const or = Array.from({ length: 150 }, (_, i) => ({ title: { equals: `v${i}` } }));
		await expect(admin.find('pages', { where: { or } } as never)).rejects.toMatchObject({ code: 'QUERY', status: 400 });
	});

	it('loads many related documents under a read rule with many values', async () => {
		const teams = Array.from({ length: 20 }, (_, i) => `t${i}`);
		const cfg = sanitizeConfig(
			defineConfig({
				collections: [
					collection({ slug: 'tags', access: { read: () => ({ team: { in: teams } }) as never }, fields: { team: f.text() } }),
					collection({ slug: 'posts', fields: { tags: f.relationship({ relationTo: 'tags', hasMany: true }) } }),
				],
			}),
		);
		const own = await createTestDb(cfg);
		try {
			const api = createLocalApi({ config: cfg, db: createD1Adapter(cfg, own.d1), user: user('admin'), source: 'local' });
			const ids: string[] = [];
			for (let i = 0; i < 95; i++) ids.push((await api.create('tags', { team: 't1' } as never)).id);
			const post = await api.create('posts', { tags: ids } as never);
			const read = (await api.findByID('posts', post.id, { depth: 1 } as never)) as unknown as { tags: unknown[] };
			expect(read.tags.filter((t) => typeof t === 'object')).toHaveLength(95);
		} finally {
			await own.dispose();
		}
	});
});
