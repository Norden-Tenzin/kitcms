// Visits every admin view at several widths and records layout issues (./checks.ts) and screenshots.
// Views are found from the admin itself (its main navigation), so the same audit runs on any kitcms app.
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Locator, Page } from '@playwright/test';
import { findLayoutIssues, type LayoutIssue } from './checks';

export const WIDTHS = [
	{ width: 320, height: 640, touch: true },
	{ width: 360, height: 740, touch: true },
	{ width: 390, height: 844, touch: true },
	{ width: 768, height: 1024, touch: true },
	{ width: 820, height: 1180, touch: true },
	{ width: 1024, height: 768, touch: false },
	{ width: 1280, height: 800, touch: false },
	{ width: 1440, height: 900, touch: false },
] as const;
export type AuditWidth = (typeof WIDTHS)[number];

export interface Finding extends LayoutIssue {
	view: string;
	width: number;
}

export interface Credentials {
	email: string;
	password: string;
}

const settle = async (page: Page) => {
	// Capped: a page that keeps a connection open (a captcha widget, live updates) never goes idle.
	await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
	await page.waitForTimeout(150);
};

/** The admin's collections and globals, from its main navigation. */
export async function discoverSections(page: Page): Promise<string[]> {
	await page.goto('/admin');
	await settle(page);
	const links = await page
		.locator('a[href*="/admin/collections/"], a[href*="/admin/globals/"]')
		.evaluateAll((anchors) =>
			anchors.map((anchor) => new URL((anchor as HTMLAnchorElement).href).pathname),
		);
	return [...new Set(links.filter((link) => /^\/admin\/(collections|globals)\/[^/]+$/.test(link)))];
}

export async function signIn(page: Page, credentials: Credentials): Promise<void> {
	await page.goto('/admin/login');
	await page.getByLabel('Email').fill(credentials.email);
	await page.getByLabel('Password').fill(credentials.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((url) => !url.pathname.endsWith('/login'));
}

/** Audits one width. Returns the findings; screenshots go to `outDir/<width>/`. */
export async function auditWidth(
	browser: Browser,
	options: {
		baseURL: string;
		size: AuditWidth;
		sections: string[];
		outDir: string;
		credentials?: Credentials;
		storageState?: string;
	},
): Promise<Finding[]> {
	const { size } = options;
	const findings: Finding[] = [];
	const shots = path.join(options.outDir, String(size.width));
	fs.mkdirSync(shots, { recursive: true });
	const contextOptions = {
		baseURL: options.baseURL,
		viewport: { width: size.width, height: size.height },
		hasTouch: size.touch,
		isMobile: size.touch,
	};

	/** Clicks, or records a `covered` finding when something else would get the click. */
	const click = async (
		page: Page,
		target: Locator,
		view: string,
		name: string,
	): Promise<boolean> => {
		try {
			await target.click({ timeout: 4000 });
			return true;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			const coveredBy = /<([^>]{0,120})>[^\n]*intercepts pointer events/.exec(message)?.[1];
			findings.push({
				kind: 'covered',
				target: name,
				view,
				width: size.width,
				detail: coveredBy ? `covered by <${coveredBy}>` : message.split('\n')[0]!.slice(0, 160),
			});
			return false;
		}
	};

	const check = async (page: Page, view: string) => {
		await settle(page);
		const issues = await page.evaluate(findLayoutIssues, {
			touch: size.touch,
			viewportWidth: size.width,
		});
		for (const issue of issues) findings.push({ ...issue, view, width: size.width });
		await page
			.screenshot({
				path: path.join(shots, `${view.replace(/[^a-z0-9-]+/gi, '_')}.png`),
				fullPage: true,
			})
			.catch(() => {});
	};

	// Signed out.
	const anonymous = await browser.newContext(contextOptions);
	const visitor = await anonymous.newPage();
	for (const view of ['login', 'forgot-password']) {
		await visitor.goto(`/admin/${view}`);
		await check(visitor, view);
	}
	await anonymous.close();

	const context = await browser.newContext({
		...contextOptions,
		...(options.storageState ? { storageState: options.storageState } : {}),
	});
	const page = await context.newPage();
	if (options.credentials) await signIn(page, options.credentials);

	await page.goto('/admin');
	await check(page, 'dashboard');
	const menu = page.getByRole('button', { name: 'Menu', exact: true });
	if ((await menu.isVisible()) && (await click(page, menu, 'dashboard', 'Menu button'))) {
		await check(page, 'dashboard-menu-open');
		await page.keyboard.press('Escape');
	}
	const account = page.getByRole('button', { name: 'Account' });
	if ((await account.isVisible()) && (await click(page, account, 'dashboard', 'Account button'))) {
		await check(page, 'account-menu-open');
		await page.keyboard.press('Escape');
	}

	for (const section of options.sections) {
		const name = section.replace('/admin/', '').replace('/', '-');
		await page.goto(section);
		await check(page, name);
		if (section.includes('/collections/')) {
			const firstDoc = await page
				.locator(`a[href^="${section}/"]`)
				.evaluateAll((anchors) =>
					anchors
						.map((anchor) => new URL((anchor as HTMLAnchorElement).href).pathname)
						.find((href) => !/\/(create|versions)$/.test(href)),
				);
			if (firstDoc) {
				await page.goto(firstDoc);
				await auditEditView(page, `${name}-edit`, check, click);
				const versions = page.locator('a[href$="/versions"]').first();
				if (
					(await versions.isVisible().catch(() => false)) &&
					(await click(page, versions, `${name}-edit`, 'Versions link'))
				) {
					await check(page, `${name}-versions`);
				}
			}
			await page.goto(`${section}/create`);
			if (!page.url().endsWith('/create')) continue;
			await auditEditView(page, `${name}-create`, check, click);
			const browse = page.getByRole('button', { name: 'Browse library' }).first();
			if (
				(await browse.isVisible().catch(() => false)) &&
				(await click(page, browse, `${name}-create`, 'Browse library button'))
			) {
				await check(page, `${name}-media-picker`);
				await page.keyboard.press('Escape');
			}
		} else {
			await auditEditView(page, name, check, click);
		}
	}
	await context.close();
	return findings;
}

/** The edit form as it opens, then each of its tabs. */
async function auditEditView(
	page: Page,
	view: string,
	check: (page: Page, view: string) => Promise<void>,
	click: (page: Page, target: Locator, view: string, name: string) => Promise<boolean>,
) {
	await check(page, view);
	const tabs = page.getByRole('tab');
	const count = await tabs.count();
	for (let index = 1; index < count; index++) {
		const tab = tabs.nth(index);
		if (!(await tab.isVisible().catch(() => false))) continue;
		const label = ((await tab.textContent()) ?? `tab-${index}`).trim().slice(0, 24);
		if (await click(page, tab, view, `tab "${label}"`)) await check(page, `${view}-tab-${label}`);
	}
}

/** Groups findings (same kind, view and element) and writes report.json and report.md. */
export function writeReport(outDir: string, title: string, findings: Finding[]): void {
	const groups = new Map<
		string,
		{ kind: string; view: string; target: string; detail: string; widths: number[] }
	>();
	for (const finding of findings) {
		const key = `${finding.kind}|${finding.view}|${finding.target}`;
		const group = groups.get(key) ?? {
			kind: finding.kind,
			view: finding.view,
			target: finding.target,
			detail: finding.detail,
			widths: [],
		};
		if (!group.widths.includes(finding.width)) group.widths.push(finding.width);
		groups.set(key, group);
	}
	const sorted = [...groups.values()].sort(
		(first, second) =>
			first.kind.localeCompare(second.kind) ||
			first.target.localeCompare(second.target) ||
			first.view.localeCompare(second.view),
	);
	fs.mkdirSync(outDir, { recursive: true });
	fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(sorted, null, '\t'));
	const lines = [
		`# Layout audit: ${title}`,
		'',
		`${findings.length} findings in ${sorted.length} groups.`,
		'',
	];
	// Small tap targets, by component (one fix each) rather than by element.
	const tapTargets = new Map<
		string,
		{ views: Set<string>; widths: Set<number>; sizes: Set<string> }
	>();
	for (const finding of findings.filter((finding) => finding.kind === 'tap-target')) {
		const component = finding.target.replace(/\[.*$|\s".*$/, '');
		const entry = tapTargets.get(component) ?? {
			views: new Set(),
			widths: new Set(),
			sizes: new Set(),
		};
		entry.views.add(finding.view);
		entry.widths.add(finding.width);
		entry.sizes.add(finding.detail);
		tapTargets.set(component, entry);
	}
	if (tapTargets.size > 0) {
		lines.push(`## Small tap targets by component (${tapTargets.size})`, '');
		for (const [component, entry] of [...tapTargets].sort(
			(first, second) => second[1].views.size - first[1].views.size,
		))
			lines.push(
				`- **${component}** in ${entry.views.size} views, e.g. ${[...entry.sizes].slice(0, 3).join(', ')}`,
			);
		lines.push('');
	}
	for (const kind of [...new Set(sorted.map((group) => group.kind))]) {
		const ofKind = sorted.filter((group) => group.kind === kind);
		lines.push(`## ${kind} (${ofKind.length})`, '');
		for (const group of ofKind)
			lines.push(
				`- **${group.target}** in \`${group.view}\` at ${group.widths.sort((first, second) => first - second).join(', ')}px: ${group.detail}`,
			);
		lines.push('');
	}
	fs.writeFileSync(path.join(outDir, 'report.md'), lines.join('\n'));
}
