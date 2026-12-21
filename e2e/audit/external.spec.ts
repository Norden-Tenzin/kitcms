// The layout audit against any running kitcms app (./playwright.config.ts):
//   AUDIT_URL=http://localhost:8787 AUDIT_EMAIL=... AUDIT_PASSWORD=... AUDIT_OUT=/tmp/audit \
//     pnpm --filter e2e exec playwright test -c audit/playwright.config.ts --workers=4
import path from 'node:path';
import { test } from '@playwright/test';
import { STORAGE_STATE } from './global-setup';
import { auditWidth, discoverSections, WIDTHS, writeReport, type Finding } from './run';

const baseURL = process.env.AUDIT_URL ?? 'http://localhost:8787';
const outDir =
	process.env.AUDIT_OUT ?? path.join(import.meta.dirname, '..', 'screenshots', 'audit-external');

test.describe.configure({ mode: 'parallel' });

for (const size of WIDTHS) {
	test(`layout at ${size.width}px`, async ({ browser }) => {
		test.setTimeout(240_000);
		const context = await browser.newContext({ baseURL, storageState: STORAGE_STATE });
		const sections = await discoverSections(await context.newPage());
		await context.close();
		const findings: Finding[] = await auditWidth(browser, {
			baseURL,
			size,
			sections,
			outDir,
			storageState: STORAGE_STATE,
		});
		writeReport(path.join(outDir, String(size.width)), `${baseURL} at ${size.width}px`, findings);
	});
}
