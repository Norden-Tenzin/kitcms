// Finds the pages of any website for the layout audit (./crawl.spec.ts), by following its own links from a few
// start pages. Same origin only; pages that share a shape (/bookings/ABC123, /bookings/XYZ789) are visited a few
// times, not all of them.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';

/** Links never followed: sign-out, APIs and files, and whatever AUDIT_SKIP adds (a regular expression). */
const alwaysSkipped = /sign-?out|log-?out|\/api\/|\.(pdf|png|jpe?g|webp|svg|xml|txt|ics|csv|zip)$/i;

/** A path with its ids replaced (segments with a digit, or long ones), so similar pages count as one. */
export const shapeOf = (pathname: string): string =>
	pathname
		.split('/')
		.map((segment) => (/\d/.test(segment) || segment.length > 24 ? ':id' : segment))
		.join('/');

export async function crawlPages(
	page: Page,
	options: { startPaths: string[]; maxPages: number; perShape: number; skip?: RegExp },
): Promise<string[]> {
	const origin = new URL(
		page.url() === 'about:blank' ? (await page.goto('/'), page.url()) : page.url(),
	).origin;
	const queue = [...options.startPaths];
	const visited: string[] = [];
	const seen = new Set<string>(queue);
	const shapeCounts = new Map<string, number>();
	while (queue.length > 0 && visited.length < options.maxPages) {
		const pathname = queue.shift()!;
		const shape = shapeOf(pathname);
		if ((shapeCounts.get(shape) ?? 0) >= options.perShape) continue;
		const response = await page.goto(pathname).catch(() => null);
		// Redirected elsewhere (signed out, a gate): the page it landed on is queued like any other link.
		const landed = new URL(page.url());
		if (
			!response ||
			response.status() >= 400 ||
			landed.origin !== origin ||
			landed.pathname !== pathname
		) {
			if (landed.origin === origin && !seen.has(landed.pathname)) {
				seen.add(landed.pathname);
				queue.push(landed.pathname);
			}
			continue;
		}
		shapeCounts.set(shape, (shapeCounts.get(shape) ?? 0) + 1);
		visited.push(pathname);
		const links = await page
			.locator('a[href]')
			.evaluateAll((anchors) => anchors.map((anchor) => (anchor as HTMLAnchorElement).href));
		for (const link of links) {
			const url = new URL(link);
			if (url.origin !== origin) continue;
			if (alwaysSkipped.test(url.pathname) || options.skip?.test(url.pathname)) continue;
			if (seen.has(url.pathname)) continue;
			seen.add(url.pathname);
			queue.push(url.pathname);
		}
	}
	return visited;
}

/** Where the crawl's page list is kept between the setup and the tests: one file per site. */
export const pageListFile = (baseURL: string): string =>
	path.join(
		import.meta.dirname,
		'..',
		'test-results',
		`crawl-pages-${baseURL.replace(/[^a-z0-9]+/gi, '-')}.json`,
	);

export const readPageList = (baseURL: string): string[] =>
	JSON.parse(fs.readFileSync(pageListFile(baseURL), 'utf8')) as string[];
