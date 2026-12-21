// Opt-in layout audit of the playground admin (E2E_AUDIT=1, project `audit`): seeds awkward content (long
// unbroken words and links, many blocks and rows, long file names), then checks every admin view at eight
// widths with ../audit. Report-only: it never fails on a finding. Results in e2e/screenshots/audit/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { ADMIN, AUTH_FILE } from '../constants';
import { auditWidth, discoverSections, WIDTHS, writeReport } from '../audit/run';
import { PNG_1X1, uid } from './helpers';

const outDir = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	'..',
	'screenshots',
	'audit',
);
const LONG_WORD = 'Supercalifragilisticexpialidocious-Donaudampfschifffahrtsgesellschaftskapitän';
const LONG_URL =
	'https://example.com/a/very/long/path/that/never/breaks/because/it/has/no/spaces/at/all/index.html?utm_source=newsletter';

test.describe.configure({ mode: 'parallel' });

async function create(
	request: APIRequestContext,
	baseURL: string,
	collection: string,
	data: Record<string, unknown>,
) {
	const response = await request.post(`/api/collections/${collection}`, {
		data: { _status: 'published', ...data },
		headers: { origin: baseURL },
	});
	expect(response.status(), await response.text()).toBe(201);
	const body = (await response.json()) as { doc?: { id: string }; id?: string };
	return body.doc ?? (body as { id: string });
}

test.beforeAll(async ({ playwright, baseURL }) => {
	const request = await playwright.request.newContext({ baseURL, storageState: AUTH_FILE });
	const upload = await request.post('/api/upload/media', {
		multipart: {
			file: {
				name: `${'a-really-long-file-name-without-breaks-'.repeat(3)}${uid('img')}.png`.replaceAll(
					' ',
					'-',
				),
				mimeType: 'image/png',
				buffer: PNG_1X1,
			},
			alt: LONG_WORD,
		},
		headers: { origin: baseURL! },
	});
	expect(upload.ok(), await upload.text()).toBeTruthy();
	const tag = await create(request, baseURL!, 'tags', { name: `${LONG_WORD} ${uid('tag')}` });
	await create(request, baseURL!, 'posts', {
		title: `${LONG_WORD} ${uid('post')}`,
		tags: [tag.id],
		publishedAt: new Date().toISOString(),
	});
	await create(request, baseURL!, 'pages', {
		title: `A page title that is long enough to wrap twice on a phone, with ${LONG_WORD} ${uid('page')}`,
		sections: Array.from({ length: 4 }, (_, index) => ({
			blockType: 'hero',
			heading: `${LONG_WORD} ${index}`,
			ctaLabel: 'Start a project with us today',
			ctaHref: LONG_URL,
		})),
	});
	await create(request, baseURL!, 'kitchen-sink', {
		title: `Field sample ${uid('sink')}`,
		summary: `${LONG_WORD} ${LONG_URL}`,
		website: LONG_URL,
		count: 42,
		address: { line: LONG_WORD, row: { city: LONG_WORD, postcode: '12345' } },
		links: Array.from({ length: 4 }, (_, index) => ({
			label: `${LONG_WORD} ${index}`,
			href: LONG_URL,
		})),
		settings: { nested: { deeply: [LONG_URL, LONG_WORD] } },
		tags: [tag.id],
	});
	await request.dispose();
});

for (const size of WIDTHS) {
	test(`layout at ${size.width}px`, async ({ browser, baseURL }) => {
		test.setTimeout(300_000);
		const context = await browser.newContext({ baseURL, storageState: AUTH_FILE });
		const sections = await discoverSections(await context.newPage());
		await context.close();
		const findings = await auditWidth(browser, {
			baseURL: baseURL!,
			size,
			sections,
			outDir,
			storageState: AUTH_FILE,
			credentials: undefined,
		});
		writeReport(
			path.join(outDir, String(size.width)),
			`playground at ${size.width}px (signed in as ${ADMIN.email})`,
			findings,
		);
	});
}
