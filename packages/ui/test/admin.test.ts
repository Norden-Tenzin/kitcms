import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import Admin from '../src/lib/Admin.svelte';
import type { AdminData, ClientCollection } from '@kitcms/core/client';

const text = (name: string, extra: object = {}) => ({
	type: 'text',
	name,
	label: name[0]!.toUpperCase() + name.slice(1),
	required: false,
	index: false,
	unique: false,
	admin: {},
	...extra,
});

const posts = {
	slug: 'posts',
	labels: { singular: 'Post', plural: 'Posts' },
	fields: [
		text('title', { required: true }),
		{ type: 'checkbox', name: 'featured', label: 'Featured', required: false, index: false, unique: false, admin: {} },
	],
	layout: [
		{ kind: 'field', name: 'title' },
		{ kind: 'field', name: 'featured' },
	],
	admin: {
		useAsTitle: 'title',
		defaultColumns: ['title', 'featured', 'updatedAt'],
		listSearchableFields: ['title'],
		hidden: false,
	},
	defaultSort: '-createdAt',
	upload: false,
	auth: false,
	access: {},
	hooks: {},
} as unknown as ClientCollection;

const base = {
	title: 'Test admin',
	branding: { colors: {} },
	user: { id: 'u1', email: 'a@b.c', name: 'A', role: 'admin' },
	nav: [{ slug: 'posts', label: 'Posts' }],
	globals: [{ slug: 'site', label: 'Site settings' }],
};

const site = {
	...posts,
	kind: 'global',
	slug: '_global_site',
	globalSlug: 'site',
	labels: { singular: 'Site settings', plural: 'Site settings' },
	fields: [text('siteName', { required: true })],
	layout: [{ kind: 'field', name: 'siteName' }],
	admin: { useAsTitle: 'id', defaultColumns: [], listSearchableFields: [], hidden: false },
} as unknown as ClientCollection;

describe('admin views (SSR smoke)', () => {
	it('renders the list view', () => {
		const data: AdminData = {
			...base,
			route: { view: 'list', collection: 'posts' },
			collection: posts,
			permissions: { create: true, update: true, delete: true },
			query: { page: 1, limit: 25, sort: 'title', q: '' },
			docs: [{ id: '01HZZZZZZZZZZZZZZZZZZZZZZZ', title: 'Hello', featured: true, updatedAt: '2026-01-02T03:04:05Z' }],
			totalDocs: 1,
			totalPages: 1,
		};
		const { body } = render(Admin, { props: { data } });
		expect(body).toContain('Hello');
		expect(body).toContain('✓');
		expect(body).toContain('type="search"');
		expect(body).toContain('aria-sort="ascending"');
		expect(body).toContain('Create new post');
		expect(body).toContain('aria-current="page"');
	});

	it('renders the edit view with submitted values and errors', () => {
		const data: AdminData = {
			...base,
			route: { view: 'edit', collection: 'posts', id: 'p1' },
			collection: posts,
			permissions: { create: true, update: true, delete: true },
			doc: { id: 'p1', title: 'Old', featured: false },
			hiddenFields: [],
			isSelf: false,
		};
		const { body } = render(Admin, {
			props: {
				data,
				form: { values: { title: 'Typed' }, errors: [{ path: 'title', message: 'Too short' }] },
			},
		});
		expect(body).toContain('value="Typed"');
		expect(body).toContain('Too short');
		expect(body).toContain('action="?/save"');
		expect(body).toContain('action="?/delete"');
	});

	it('renders the create view', () => {
		const data: AdminData = {
			...base,
			route: { view: 'create', collection: 'posts' },
			collection: posts,
			permissions: { create: true, update: true, delete: true },
			doc: {},
		};
		const { body } = render(Admin, { props: { data } });
		expect(body).toContain('New post');
		expect(body).not.toContain('action="?/delete"');
	});
});

describe('globals (SSR smoke)', () => {
	const globalData = (update = true): AdminData => ({
		...base,
		route: { view: 'global', global: 'site' },
		collection: site,
		permissions: { create: false, update, delete: false },
		doc: { id: 'site', siteName: 'Hotel', updatedAt: '2026-01-02T03:04:05Z' },
		hiddenFields: [],
	});

	it('renders the global edit view without delete, and the nav section', () => {
		const { body } = render(Admin, { props: { data: globalData() } });
		expect(body).toContain('value="Hotel"');
		expect(body).toContain('action="?/save"');
		expect(body).not.toContain('action="?/delete"');
		expect(body).toContain('Globals');
		expect(body).toContain('/admin/globals/site');
		expect(body).toContain('aria-current="page"');
		expect(body).not.toContain('New');
	});

	it('renders a custom field component inside the field shell and submits its value as JSON', () => {
		const look = { type: 'json', name: 'look', label: 'Look', required: false, admin: { component: 'lookEditor', description: 'Colours and fonts' } };
		const withLook = { ...site, fields: [...site.fields, look], layout: [...site.layout, { kind: 'field', name: 'look' }] } as unknown as ClientCollection;
		const data = { ...globalData(), collection: withLook, doc: { id: 'site', siteName: 'Hotel', look: { primary: '#123456' } } } as AdminData;
		const registered = render(Admin, { props: { data, admin: { fields: { lookEditor: () => new Promise(() => {}) } } } });
		expect(registered.body).toContain('Colours and fonts');
		expect(registered.body).toMatch(/<input type="hidden" name="look" value="\{&quot;primary&quot;:&quot;#123456&quot;\}"/);
		expect(registered.body).toContain('Loading…');
		const missing = render(Admin, { props: { data } });
		expect(missing.body).toContain('No component "lookEditor" is registered');
		expect(missing.body).toContain('name="look"');
	});

	it('titles a global by its label, not its slug', () => {
		const { body } = render(Admin, { props: { data: globalData() } });
		expect(body).toMatch(/<h1[^>]*>Site settings<\/h1>/);
	});

	it('lists a global with a group in that group, not under Globals', () => {
		const data = {
			...globalData(),
			nav: [{ slug: 'posts', label: 'Posts', group: 'Content' }],
			globals: [{ slug: 'site', label: 'Site settings', group: 'Content' }],
		};
		const { body } = render(Admin, { props: { data } });
		expect(body).not.toContain('>Globals<');
		const content = body.slice(body.indexOf('>Content<'));
		expect(content).toContain('/admin/globals/site');
		expect(content.indexOf('/admin/collections/posts')).toBeLessThan(content.indexOf('/admin/globals/site'));
	});

	it('orders sidebar groups by admin.groupOrder, the rest alphabetically', () => {
		const data = {
			...globalData(),
			nav: [
				{ slug: 'posts', label: 'Posts', group: 'Content' },
				{ slug: 'rooms', label: 'Rooms', group: 'Hotel' },
				{ slug: 'redirects', label: 'Redirects', group: 'SEO' },
			],
			globals: [{ slug: 'site', label: 'Room page', group: 'Templates' }],
			groupOrder: ['Content', 'Templates'],
		};
		const { body } = render(Admin, { props: { data } });
		const headings = [...body.matchAll(/class="group[^"]*">([^<]+)</g)].map((match) => match[1]);
		expect(headings).toEqual(['Content', 'Templates', 'Hotel', 'SEO']);
	});

	it('shows a group heading once when a plugin panel shares it', () => {
		const data = {
			...globalData(),
			globals: [{ slug: 'site', label: 'Site settings', group: 'Site' }],
			panels: [{ plugin: 'onboarding', id: 'start', label: 'Getting started', group: 'Site' }],
		};
		const { body } = render(Admin, { props: { data } });
		expect(body.match(/>Site</g)?.length).toBe(1);
		const site = body.slice(body.indexOf('>Site<'));
		expect(site.indexOf('/admin/globals/site')).toBeLessThan(site.indexOf('Getting started'));
	});

	it('is read-only without update permission', () => {
		const { body } = render(Admin, { props: { data: globalData(false) } });
		expect(body).toContain('view this global but not change it');
	});

	it('lists globals on the dashboard', () => {
		const data: AdminData = {
			...base,
			route: { view: 'dashboard' },
			collections: [{ slug: 'posts', label: 'Posts', totalDocs: 2 }],
			globals: [{ slug: 'site', label: 'Site settings', description: 'Global things' }],
		};
		const { body } = render(Admin, { props: { data } });
		expect(body).toContain('data-testid="global-card"');
		expect(body).toContain('Global things');
	});

	it('links references from a global to it, labelled', () => {
		const { body } = render(Admin, {
			props: {
				data: globalData(),
				form: { message: 'In use', references: [{ collection: '_global_site', id: 'site', path: 'logo' }] },
			},
		});
		expect(body).toContain('data-testid="references"');
		expect(body).toMatch(/<a href="[^"]*\/admin\/globals\/site">Site settings<\/a>/);
	});
});

describe('admin branding (SSR smoke)', () => {
	const listData = (branding: AdminData['branding']): AdminData => ({
		...base,
		branding,
		route: { view: 'list', collection: 'posts' },
		collection: posts,
		permissions: { create: true, update: true, delete: true },
		query: { page: 1, limit: 25, sort: 'title', q: '' },
		docs: [],
		totalDocs: 0,
		totalPages: 1,
	});
	const rootStyle = (body: string) => body.match(/<div class="kitcms-admin"[^>]*>/)?.[0] ?? '';

	it('sets accent CSS variables inline on the admin root', () => {
		const { body } = render(Admin, {
			props: { data: listData({ colors: { accent: '#ff0066', accentText: '#101010' } }) },
		});
		const root = rootStyle(body);
		expect(root).toContain('--kc-accent: #ff0066');
		expect(root).toContain('--kc-accent-text: #101010');
	});

	it('sets only the variables that are configured', () => {
		const { body } = render(Admin, { props: { data: listData({ colors: { accent: '#ff0066' } }) } });
		const root = rootStyle(body);
		expect(root).toContain('--kc-accent: #ff0066');
		expect(root).not.toContain('--kc-accent-text');
	});

	it('renders the logo in the sidebar next to the title', () => {
		const { body } = render(Admin, {
			props: { data: listData({ logo: 'https://cdn.example.com/logo.svg', colors: {} }) },
		});
		// Svelte adds scoped class hashes and hydration comments, so match loosely. The logo is decorative
		// (empty alt): the title beside it names the link.
		expect(body).toMatch(
			/<a class="brand[^"]*"[^>]*>(?:<!--[^>]*-->)*<img class="logo[^"]*" src="https:\/\/cdn\.example\.com\/logo\.svg" alt=""\/>(?:<!--[^>]*-->)*\s*<span[^>]*>Test admin<\/span><\/a>/,
		);
	});

	it('renders no inline variables and no logo without branding', () => {
		const { body } = render(Admin, { props: { data: listData({ colors: {} }) } });
		expect(rootStyle(body)).not.toContain('--kc-');
		expect(body).not.toContain('<img');
		expect(body).toMatch(/<a class="brand[^"]*"/);
	});

	it('shows the logo on the login and first-user pages', () => {
		const branding = { logo: 'https://cdn.example.com/logo.svg', colors: {} };
		const logo = /<img class="logo[^"]*" src="https:\/\/cdn\.example\.com\/logo\.svg"/;
		const login = render(Admin, {
			props: { data: { title: 'Test admin', branding, route: { view: 'login' } } as AdminData },
		});
		expect(login.body).toMatch(logo);
		const first = render(Admin, {
			props: { data: { title: 'Test admin', branding, route: { view: 'create-first-user' } } as AdminData },
		});
		expect(first.body).toMatch(logo);
	});

	it('asks for the setup token only when there is one, and shows no form while it is missing', () => {
		const first = (setup?: 'open' | 'token' | 'missing') =>
			render(Admin, { props: { data: { title: 'T', branding: { colors: {} }, route: { view: 'create-first-user' }, setup } as AdminData } }).body;
		expect(first()).not.toContain('setupToken');
		expect(first('open')).not.toContain('setupToken');
		expect(first('token')).toContain('name="setupToken"');
		expect(first('missing')).not.toContain('<form');
		expect(first('missing')).toContain('KITCMS_SETUP_TOKEN');
	});

	it('shows no logo on the login page without branding', () => {
		const login = render(Admin, {
			props: { data: { title: 'Test admin', branding: { colors: {} }, route: { view: 'login' } } as AdminData },
		});
		expect(login.body).not.toContain('<img');
		expect(login.body).not.toContain('--kc-');
	});
});

describe('media library (SSR smoke)', () => {
	const media = {
		...posts,
		slug: 'media',
		labels: { singular: 'File', plural: 'Media' },
		upload: { mimeTypes: ['image/*'], maxFileSize: 1000000 },
	} as unknown as ClientCollection;
	const listData = (view?: 'grid' | 'table'): AdminData => ({
		...base,
		route: { view: 'list', collection: 'media' },
		collection: media,
		permissions: { create: true, update: true, delete: true },
		query: { page: 1, limit: 25, sort: '-createdAt', q: '', view },
		docs: [
			{ id: 'm1', filename: 'cat.png', mimeType: 'image/png', url: '/f/cat.png', filesize: 2048, width: 10, height: 20 },
			{ id: 'm2', filename: 'doc.pdf', mimeType: 'application/pdf', url: '/f/doc.pdf', filesize: 500 },
		],
		totalDocs: 2,
		totalPages: 1,
	});

	it('renders a grid with tiles linking to edit and bulk checkboxes', async () => {
		const { FORM } = await import('@kitcms/core/client');
		const { body } = render(Admin, { props: { data: listData() } });
		expect(body).toContain('media-grid');
		expect(body).toContain('/collections/media/m1');
		expect(body).toContain('cat.png');
		expect(body).toContain('10×20');
		expect(body).toContain('PDF');
		expect(body).toContain(`name="${FORM.ids}"`);
		expect(body).toContain('form="kc-bulk"');
		expect(body).toContain('kc-upload');
	});

	it('renders the table when view=table', () => {
		const { body } = render(Admin, { props: { data: listData('table') } });
		expect(body).not.toContain('media-grid');
		expect(body).toContain('<table');
	});

	it('MediaPicker renders closed and open', async () => {
		const MediaPicker = (await import('../src/lib/media/MediaPicker.svelte')).default;
		const closed = render(MediaPicker, { props: { open: false, collection: 'media', onselect: () => {} } });
		expect(closed.body).toContain('<dialog');
		expect(closed.body).not.toContain('Media library');
		const open = render(MediaPicker, { props: { open: true, collection: 'media', multiple: true, max: 3, onselect: () => {} } });
		expect(open.body).toContain('Media library');
		expect(open.body).toContain('Confirm');
		expect(open.body).toContain('aria-labelledby');
	});
});
