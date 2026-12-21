// Signs in once for the external audit and saves the session (kitcms limits sign-ins per email, so the
// parallel widths must not each sign in).
import path from 'node:path';
import { chromium } from '@playwright/test';
import { signIn } from './run';

const appUrl = process.env.AUDIT_URL ?? 'http://localhost:8787';
/** One session file per app address, so audits of two apps can run at the same time. */
export const STORAGE_STATE = path.join(
	import.meta.dirname,
	'..',
	'test-results',
	`audit-session-${appUrl.replace(/[^a-z0-9]+/gi, '-')}.json`,
);

export default async function globalSetup(): Promise<void> {
	const browser = await chromium.launch();
	const page = await browser.newPage({ baseURL: appUrl });
	await signIn(page, {
		email: process.env.AUDIT_EMAIL ?? '',
		password: process.env.AUDIT_PASSWORD ?? '',
	});
	await page.context().storageState({ path: STORAGE_STATE });
	await browser.close();
}
