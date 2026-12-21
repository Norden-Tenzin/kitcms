// Settings for the crawling audit, from the environment (see ./crawl.spec.ts).
import path from 'node:path';

export function crawlSettings() {
	return {
		baseURL: process.env.AUDIT_URL ?? 'http://localhost:5173',
		/** Comma-separated paths to start from, e.g. "/,/staff". */
		startPaths: (process.env.AUDIT_START ?? '/').split(',').map((start) => start.trim()),
		/** A Playwright storage state (a signed-in session) to crawl with, if the pages need one. */
		storageState: process.env.AUDIT_STORAGE_STATE || undefined,
		skip: process.env.AUDIT_SKIP ? new RegExp(process.env.AUDIT_SKIP) : undefined,
		maxPages: Number(process.env.AUDIT_MAX_PAGES ?? 60),
		perShape: Number(process.env.AUDIT_PER_SHAPE ?? 2),
		outDir:
			process.env.AUDIT_OUT ?? path.join(import.meta.dirname, '..', 'screenshots', 'audit-crawl'),
	};
}
