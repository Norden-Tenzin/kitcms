// The landing page's launch content. `kitcms.seed.ts` puts it in a new database;
// `kitcms.refresh.ts` puts it in one that already has a home page. After that the CMS is the source.
import type { InputOf } from '@kitcms/core';
import { GITHUB } from '#lib/site-defaults.ts';
import type config from '../kitcms.config';

const CONFIG_SAMPLE = `import { collection, defineConfig, fields as f } from '@kitcms/core';

export default defineConfig({
	collections: [
		collection({
			slug: 'posts',
			versions: { drafts: { autosave: true } },
			access: { read: () => true },
			fields: {
				title: f.text({ required: true }),
				slug: f.slug({ from: 'title', unique: true }),
				publishedAt: f.date(),
				body: f.richText(),
			},
		}),
	],
});`;

export const homeMeta = {
	title: 'kitcms: the CMS for SvelteKit on Cloudflare',
	description:
		'A code-first CMS that installs into your SvelteKit app. Your team edits live, and it all runs on your own Cloudflare account: Workers, D1, R2 and Durable Objects.',
};

export const homeSections: NonNullable<InputOf<typeof config, 'pages'>['sections']> = [
	{
		blockType: 'hero',
		heading: 'The CMS for SvelteKit on Cloudflare',
		subheading: 'Define your content in TypeScript. Your team edits it live, in an admin that ships inside your own site.',
		deployButton: true,
		primary: { label: 'Follow the quickstart', href: '/docs/getting-started/quickstart' },
	},
	{
		blockType: 'liveDemo',
		caption: 'Try it: change the heading, or take over the subheading from Tashi.',
	},
	{
		blockType: 'start',
		title: 'Two ways to start',
		commands: 'pnpm create kitcms@latest my-site\ncd my-site\npnpm dev\n\n# then open http://localhost:5173/admin',
	},
	{
		blockType: 'presence',
		title: 'Nobody overwrites anybody',
		text: 'The field you type in is yours until you leave it. Others watch the words appear, and can take over. Autosave stores only what you changed.',
	},
	{
		blockType: 'codeShowcase',
		title: 'Write a collection, get an admin',
		text: 'This is the whole definition. kitcms makes the D1 migration, the edit form and the types.',
		filename: '',
		language: 'ts',
		caption: 'The edit form for a new post, with a title, slug, date and body',
		code: CONFIG_SAMPLE,
	},
	{
		blockType: 'features',
		title: 'Built for real sites',
		items: [
			{
				title: 'One pipeline for every write',
				text: 'The admin, REST, RPC and your own server code all go through the same access rules, hooks and validation.',
			},
			{
				title: 'Drafts and versions',
				text: 'Autosaved drafts, a full history, and any version can be restored.',
			},
			{
				title: 'Live preview',
				text: 'Your own Svelte components render the preview, so it is the real page.',
			},
			{
				title: 'Headless when you need it',
				text: 'Other Workers read content over a Service Binding with a typed client. No public API keys.',
			},
		],
	},
	{
		blockType: 'requirements',
		title: 'It runs on your own account',
		intro: 'Needs the Workers Paid plan. Password hashing takes more CPU time than the Free plan allows.',
		items: [
			{ name: 'Workers', why: 'Runs your site, the admin and the API together.' },
			{ name: 'D1', why: 'Keeps content, users and versions.' },
			{ name: 'R2', why: 'Stores uploaded files in a bucket you own.' },
			{ name: 'Durable Objects', why: 'Carry live editing: who is online, and what they are typing.' },
		],
	},
	{ blockType: 'latestRelease', title: 'New in' },
	{
		blockType: 'cta',
		heading: 'Your site, live in minutes',
		deployButton: true,
		primary: { label: 'Read the quickstart', href: '/docs/getting-started/quickstart' },
		secondary: { label: 'Star kitcms on GitHub', href: GITHUB },
	},
];
