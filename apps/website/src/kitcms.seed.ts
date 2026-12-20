// Launch content for kitcms.dev: `pnpm db:seed` (local D1) or `pnpm db:seed:remote`.
// Idempotent: every document is created only when it does not exist yet, so running it again never
// overwrites what the editor changed. No media is seeded (blocks handle missing images).
import { defineSeed, type RichTextDoc, type RichTextNode } from '@kitcms/core';
import { siteDefaults } from '#lib/site-defaults.ts';
import { homeMeta, homeSections } from './content/home.ts';

// ---- Tiptap JSON helpers ----------------------------------------------------------------------

const text = (value: string): RichTextNode => ({ type: 'text', text: value });
const p = (...content: string[]): RichTextNode => ({
	type: 'paragraph',
	content: content.map(text),
});
const h = (level: number, value: string): RichTextNode => ({
	type: 'heading',
	attrs: { level },
	content: [text(value)],
});
const ul = (...items: string[]): RichTextNode => ({
	type: 'bulletList',
	content: items.map((i) => ({ type: 'listItem', content: [p(i)] })),
});
const doc = (...content: RichTextNode[]): RichTextDoc => ({ type: 'doc', content });

// ---- Seed -------------------------------------------------------------------------------------

export default defineSeed(async ({ ensure, ensureGlobal, log }) => {
	const bySlug = (slug: string) => ({ slug: { equals: slug } });

	// Release post (published: the seed creates it without `draft`)
	await ensure('posts', {
		where: bySlug('kitcms-0-1'),
		data: {
			slug: 'kitcms-0-1',
			title: 'kitcms 0.1',
			kind: 'release',
			version: '0.1.1',
			publishedAt: '2026-11-18T12:00:00.000Z',
			excerpt:
				'The first public release: a code-first CMS for SvelteKit that runs on Cloudflare Workers, D1 and R2.',
			body: doc(
				p('kitcms 0.1 is out on npm. Start a project with pnpm create kitcms@latest.'),
				h(2, "What's in it"),
				ul(
					'Collections, globals, blocks and every field type, defined in TypeScript',
					'A Svelte 5 admin with drafts, autosave, version history and live preview',
					'Access control and hooks on every read and write',
					'Sign-in with Better Auth, users and roles',
					'Uploads to R2 with image resizing',
					'The Local API, REST, and Service Binding RPC with a typed client',
					'Plugins: SEO (meta, sitemap, robots, redirects), enquiry forms and entitlements',
					'Two templates: blank and website',
				),
				h(2, 'Known issue'),
				p('0.1.0 failed to install from npm. Use 0.1.1 or later.'),
			),
		},
	});

	// Home page
	await ensure('pages', {
		where: bySlug('home'),
		data: {
			title: 'Home',
			slug: 'home',
			// `meta` is added by the SEO plugin, so it is not in the inferred type (spread skips the check).
			...{
				meta: homeMeta,
			},
			sections: homeSections,
		},
	});

	// Site settings
	await ensureGlobal('site', siteDefaults);
	log('Seed done. Open /admin to edit it.');
});
