// The layout audit for any website, its pages found by following its links (./crawl-pages.ts):
//   AUDIT_URL=http://localhost:5173 AUDIT_START=/,/rooms AUDIT_OUT=/tmp/audit \
//     pnpm --filter e2e exec playwright test -c audit/crawl.config.ts --workers=4
// Optional: AUDIT_STORAGE_STATE (a signed-in session), AUDIT_SKIP (a regular expression of paths not to follow),
// AUDIT_MAX_PAGES (60) and AUDIT_PER_SHAPE (2 pages per shape like /bookings/:id).
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { findLayoutIssues } from './checks';
import { readPageList } from './crawl-pages';
import { crawlSettings } from './crawl.spec-settings';
import { WIDTHS, writeReport, type Finding } from './run';

const settings = crawlSettings();

test.describe.configure({ mode: 'parallel' });

for (const size of WIDTHS) {
	test(`layout at ${size.width}px`, async ({ browser }) => {
		test.setTimeout(600_000);
		const pages = readPageList(settings.baseURL);
		const context = await browser.newContext({
			baseURL: settings.baseURL,
			storageState: settings.storageState,
			viewport: { width: size.width, height: size.height },
			hasTouch: size.touch,
			isMobile: size.touch,
		});
		const page = await context.newPage();
		const shots = path.join(settings.outDir, String(size.width));
		fs.mkdirSync(shots, { recursive: true });
		const findings: Finding[] = [];
		const record = async (view: string) => {
			await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
			await page.waitForTimeout(150);
			const issues = await page.evaluate(findLayoutIssues, {
				touch: size.touch,
				viewportWidth: size.width,
			});
			findings.push(...issues.map((issue) => ({ ...issue, view, width: size.width })));
			await page.screenshot({ path: path.join(shots, `${view}.png`), fullPage: true });
		};
		for (const pathname of pages) {
			const view = pathname === '/' ? 'home' : pathname.slice(1).replace(/[^a-z0-9]+/gi, '-');
			await page.goto(pathname);
			await record(view);
			// A collapsed menu (the phone navigation): open it and check it too, once per page shape is enough,
			// so only on the start pages.
			if (!settings.startPaths.includes(pathname)) continue;
			const menuButton = page
				.locator('header button[aria-expanded="false"], nav button[aria-expanded="false"]')
				.first();
			if (await menuButton.isVisible().catch(() => false)) {
				await menuButton.click();
				await record(`${view}-menu-open`);
			}
		}
		await context.close();
		writeReport(shots, `${settings.baseURL} at ${size.width}px`, findings);
	});
}
