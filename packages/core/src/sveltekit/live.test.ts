// What the Worker tells the live room about each person (SECURITY-CRITICAL), on a real D1.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ dev: true, building: false }));
vi.mock('$app/paths', () => ({ base: '', resolve: (id: string) => id }));
vi.mock('$app/server', () => ({ getRequestEvent: () => undefined }));
vi.mock('./index', () => ({ getKitcms: (locals: { k: unknown }) => locals.k }));

import { createTestDb, type TestDb } from '../../test/d1';
import { createLocalApi } from '../api/local';
import { collection, defineConfig, global } from '../config/collection';
import { fields as f } from '../config/fields';
import type { KitcmsUser } from '../config/hooks';
import { sanitizeConfig } from '../config/sanitize';
import { createD1Adapter } from '../db/d1';
import type { Grant } from '../live/state';
import { POST } from './api';

const isAdmin = ({ req }: { req: { user: KitcmsUser | null } }) => req.user?.role === 'admin';
const config = sanitizeConfig(
	defineConfig({
		collections: [
			collection({
				slug: 'posts',
				admin: { useAsTitle: 'title' },
				access: { update: ({ req }) => (req.user?.role === 'admin' ? true : { owner: { equals: req.user?.id ?? '' } }) },
				fields: {
					title: f.text(),
					owner: f.text(),
					secret: f.text({ access: { read: isAdmin } }),
					fee: f.number({ access: { update: isAdmin } }),
					mood: f.text({ access: { read: ({ data }: { data?: Record<string, unknown> }) => data?.owner === 'x' } }),
					rows: f.array({ fields: { note: f.text({ access: { read: isAdmin } }) } }),
				},
			}),
			collection({ slug: 'payroll', access: { read: isAdmin }, fields: { name: f.text() } }),
		],
		globals: [global({ slug: 'site', fields: { name: f.text() } })],
	}),
);

let db: TestDb;
let grants: Grant[];
const calls: unknown[][] = [];
const room = {
	admit: async (g: Grant) => (grants.push(g), 'ticket'),
	place: async (...a: [string, string, Grant]) => (calls.push(a), grants.push(a[2]), true),
	recolor: async (...a: unknown[]) => void calls.push(a),
	kick: async (...a: unknown[]) => void calls.push(a),
};
const users = {} as Record<'admin' | 'ed', KitcmsUser>;
let post: string;

const cmsFor = (user: KitcmsUser | null) =>
	createLocalApi({
		config, db: createD1Adapter(config, db.d1), user, source: 'admin', onUserAccessChange: (id) => room.kick(id),
	});

async function call(user: KitcmsUser | null, body: unknown, opts: { path?: string; origin?: string; env?: object } = {}) {
	const path = opts.path ?? 'admin/live';
	const url = new URL(`http://x.test/api/${path}`);
	const k = {
		config, user, cms: cmsFor(user), cmsFor,
		env: { KITCMS_LIVE: { idFromName: (n: string) => n, get: () => room }, ...opts.env },
	};
	const request = new Request(url, { method: 'POST', body: JSON.stringify(body), headers: { origin: opts.origin ?? url.origin } });
	const res = await POST({ url, request, params: { path }, locals: { k } } as never);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeAll(async () => {
	db = await createTestDb(config);
	const cms = cmsFor(null);
	for (const role of ['admin', 'ed'] as const) {
		const u = await cms.create('users', { email: `${role}@x.test`, name: role, role: role === 'ed' ? 'editor' : role }, { overrideAccess: true });
		users[role] = { id: u!.id, email: u!.email as string, name: role, role: u!.role as string, collection: 'users' };
	}
	post = (await cms.create('posts', { title: 'Hello', owner: users.ed.id }, { overrideAccess: true }))!.id;
});
afterAll(() => db.dispose());
beforeEach(() => {
	grants = [];
	calls.length = 0;
});

describe('POST /api/admin/live', () => {
	it('needs a session, the same origin and the binding', async () => {
		expect((await call(null, { path: '' })).status).toBe(401);
		expect((await call(users.admin, { path: '' }, { origin: 'https://evil.test' })).status).toBe(403);
		expect((await call(users.admin, { path: '' }, { env: { KITCMS_LIVE: undefined } })).status).toBe(404);
		expect((await call({ ...users.ed, role: 'stranger' }, { path: '' })).status).toBe(403);
		expect(grants).toEqual([]);
	});
	it('tells the room what an editor may see and change', async () => {
		const res = await call(users.ed, { path: `collections/posts/${post}` });
		expect(res.body).toMatchObject({ ticket: 'ticket', me: { id: users.ed.id, name: 'ed' } });
		expect(typeof res.body.updatedAt).toBe('string');
		expect(grants[0]).toMatchObject({
			sees: { posts: 2, users: 2, _global_site: 2 },
			at: {
				section: 'posts', id: post, title: 'Hello', edit: true,
				hidden: ['secret', 'rows.note'],
				unsure: ['mood'],
				locked: ['secret', 'fee', 'rows.note'],
			},
		});
		expect(grants[0]!.sees).not.toHaveProperty('payroll');
	});
	it('an admin sees and changes everything', async () => {
		await call(users.admin, { path: `collections/posts/${post}` });
		expect(grants[0]).toMatchObject({ sees: { payroll: 2 }, at: { hidden: [], locked: [] } });
	});
	it("doesn't let someone in where the content or the rules say no", async () => {
		const other = (await cmsFor(null).create('posts', { title: 'Theirs', owner: 'someone' }, { overrideAccess: true }))!.id;
		await call(users.ed, { path: `collections/posts/${other}` });
		expect(grants[0]!.at).toMatchObject({ id: other, edit: false });
		await call(users.ed, { path: 'collections/payroll' });
		expect(grants[1]!.at).toBeUndefined();
		await call(users.ed, { path: 'collections/posts/nope' });
		expect(grants[2]!.at).toEqual({ section: 'posts', edit: false, hidden: [], unsure: [], locked: [] });
		await call(users.ed, { path: 'collections/__proto__/x' });
		expect(grants[3]!.at).toBeUndefined();
	});
	it('read-only sites: presence without editing', async () => {
		await call(users.admin, { path: 'globals/site' }, { env: { KITCMS_READ_ONLY: '1' } });
		expect(grants[0]!.at).toMatchObject({ section: '_global_site', edit: false });
	});
	it('moves a tab as the signed-in user, whatever the body says', async () => {
		const res = await call(users.ed, { path: 'collections/posts', seat: 's1', userId: users.admin.id });
		expect(res.body.moved).toBe(true);
		expect(calls[0]!.slice(0, 2)).toEqual(['s1', users.ed.id]);
	});
	it('gives everyone a lasting colour, and lets them change only their own', async () => {
		const color = async (u: KitcmsUser) => ((await call(u, { path: '' })).body.me as { color: string }).color;
		const [a, b] = [await color(users.admin), await color(users.ed)];
		expect(a).not.toBe(b);
		expect(await color(users.admin)).toBe(a);
		for (const bad of ['red', '#12', 'url(x)', null]) {
			expect((await call(users.ed, { color: bad }, { path: 'admin/live/color' })).status).toBe(400);
		}
		const res = await call(users.ed, { color: '#FFCC00', userId: users.admin.id }, { path: 'admin/live/color' });
		expect(res.body).toEqual({ color: '#ffcc00' });
		expect(await color(users.ed)).toBe('#ffcc00');
		expect(await color(users.admin)).toBe(a);
	});
});

it('a changed role or a deleted user ends their live connections, other edits do not', async () => {
	const cms = cmsFor(null);
	const u = (await cms.create('users', { email: 'z@x.test', name: 'z', role: 'admin' }, { overrideAccess: true }))!;
	await cms.update('users', u.id, { name: 'zz' }, { overrideAccess: true });
	expect(calls).toEqual([]);
	await cms.update('users', u.id, { role: 'editor' }, { overrideAccess: true });
	expect(calls).toEqual([[u.id]]);
	await cms.delete('users', u.id, { overrideAccess: true });
	expect(calls).toEqual([[u.id], [u.id]]);
});
