// Crawls the site once before the per-width tests (./crawl.spec.ts) and saves the page list.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { crawlPages, pageListFile } from './crawl-pages';
import { crawlSettings } from './crawl.spec-settings';

export default async function crawlSetup(): Promise<void> {
	const settings = crawlSettings();
	const browser = await chromium.launch();
	const context = await browser.newContext({
		baseURL: settings.baseURL,
		storageState: settings.storageState,
	});
	const page = await context.newPage();
	await page.goto(settings.startPaths[0] ?? '/');
	const pages = await crawlPages(page, settings);
	await browser.close();
	const file = pageListFile(settings.baseURL);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify(pages, null, '\t'));
	console.log(`crawl: ${pages.length} pages on ${settings.baseURL}`);
}
