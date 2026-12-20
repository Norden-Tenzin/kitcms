import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { hydrated, idFromUrl, uid } from './helpers';

// Live editing with two people in two browsers: `page` is the admin, `ed` an editor.
const EDITOR = { name: 'Priya Rao', email: `${uid('priya').replace(' ', '-')}@e2e.test`, password: 'e2e-password-456' };
let editor: BrowserContext;
let editorUrl: string;

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await hydrated(page);
}
const title = (page: Page) => page.locator('input[name="title"]');
const field = (page: Page, name: string) => page.locator('.kc-field', { has: page.locator(`[name="${name}"]`) }).last();
/** The people shown beside the page title. */
const here = (page: Page) => page.locator('.title-row').getByTestId('avatars');

async function newPage(page: Page, label: string, collection = 'pages'): Promise<{ name: string; url: string }> {
	const name = uid(label);
	await open(page, `/admin/collections/${collection}/create`);
	await title(page).fill(name);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/collections/${collection}/(?!create)[^/]+$`));
	return { name, url: `/admin/collections/${collection}/${idFromUrl(page.url(), collection)}` };
}
async function both(page: Page, ed: Page, url: string): Promise<void> {
	await Promise.all([open(page, url), open(ed, url)]);
	await expect(here(page)).toBeVisible();
	await expect(here(ed)).toBeVisible();
}
async function signIn(browser: Browser): Promise<BrowserContext> {
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, permissions: ['clipboard-read', 'clipboard-write'] });
	const page = await context.newPage();
	await page.goto('/admin');
	await page.getByLabel('Email').fill(EDITOR.email);
	await page.getByLabel('Password').fill(EDITOR.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByTestId('whoami')).toHaveText(EDITOR.email);
	await page.close();
	return context;
}

test.beforeAll(async ({ browser }) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await open(page, '/admin/collections/users/create');
	await page.locator('input[name="email"]').fill(EDITOR.email);
	await page.locator('input[name="name"]').fill(EDITOR.name);
	await page.locator('input[type="password"]').fill(EDITOR.password);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/collections\/users\/(?!create)[^/]+$/);
	editorUrl = page.url();
	await context.close();
	editor = await signIn(browser);
});
test.afterAll(() => editor.close());

let ed: Page;
test.beforeEach(async () => {
	ed = await editor.newPage();
});
test.afterEach(() => ed.close());

test('who is online, and where: button, list, sidebar and rows', async ({ page }) => {
	const doc = await newPage(page, 'Live where');
	await open(page, '/admin');
	await expect(page.getByTestId('online')).toHaveCount(0);
	await open(ed, doc.url);
	await page.getByTestId('online').click();
	const list = page.getByRole('dialog', { name: 'Who is online' });
	await expect(list).toContainText(EDITOR.name);
	await expect(page.locator('#kc-nav a', { hasText: 'Pages' }).getByLabel(EDITOR.name)).toBeVisible();
	await list.getByRole('link', { name: `Pages / ${doc.name}` }).click();
	await expect(page).toHaveURL(new RegExp(`${doc.url}$`));
	await expect(here(page).getByLabel(EDITOR.name)).toBeVisible();
	await page.getByRole('link', { name: 'Pages' }).first().click();
	await expect(page.locator('tbody tr', { hasText: doc.name }).getByLabel(EDITOR.name)).toBeVisible();
	// They go elsewhere, then leave.
	await ed.getByRole('link', { name: 'Dashboard' }).click();
	await expect(page.locator('tbody tr', { hasText: doc.name }).getByTestId('avatars')).toHaveCount(0);
	await ed.close();
	await expect(page.getByTestId('online')).toHaveCount(0);
});

test('typing shows up for the other person, in a field only one can use, and is saved by itself', async ({ page }) => {
	const doc = await newPage(page, 'Live typing');
	await both(page, ed, doc.url);
	await title(ed).click();
	await expect(field(page, 'title').getByTestId('holder')).toHaveText(EDITOR.name);
	await title(ed).fill(`${doc.name} by Priya`);
	await expect(title(page)).toHaveValue(`${doc.name} by Priya`);
	// At the same time, in another field.
	await page.locator('input[name="slug"]').fill('live-typing-slug');
	await expect(ed.locator('input[name="slug"]')).toHaveValue('live-typing-slug');
	await expect(title(page)).toHaveValue(`${doc.name} by Priya`);
	await expect(page.getByTestId('autosave')).toHaveText('Draft saved just now');
	await expect(ed.getByTestId('autosave')).toHaveText('Draft saved just now');
	await expect(page.getByTestId('doc-status')).toHaveText('Published, with draft changes');
	for (const p of [page, ed]) await expect(p.getByTestId('conflict')).toHaveCount(0);
	// Leaving the field frees it.
	await ed.getByRole('heading', { level: 1 }).click();
	await expect(page.getByTestId('holder')).toHaveCount(0);
	await page.reload();
	await expect(title(page)).toHaveValue(`${doc.name} by Priya`);
	await expect(page.locator('input[name="slug"]')).toHaveValue('live-typing-slug');
});

test('both type without a break: nothing is lost and nobody sees a conflict', async ({ page }) => {
	const doc = await newPage(page, 'Live together');
	await both(page, ed, doc.url);
	for (const p of [page, ed]) {
		await p.getByRole('button', { name: 'Add block' }).click();
		await p.getByRole('menuitem', { name: 'Hero' }).click();
		await expect(ed.locator('[name$=".heading"]')).toHaveCount(p === page ? 1 : 2);
	}
	await expect(page.locator('[name$=".heading"]')).toHaveCount(2);
	const text = 'the quick brown fox jumps over the lazy dog, twice over';
	await Promise.all([
		page.locator('[name="sections.0.heading"]').pressSequentially(text, { delay: 90 }),
		ed.locator('[name="sections.1.heading"]').pressSequentially(text.toUpperCase(), { delay: 90 }),
	]);
	for (const p of [page, ed]) {
		await expect(p.locator('[name="sections.0.heading"]')).toHaveValue(text);
		await expect(p.locator('[name="sections.1.heading"]')).toHaveValue(text.toUpperCase());
		await expect(p.getByTestId('autosave')).toHaveText('Draft saved just now');
		await expect(p.getByTestId('conflict')).toHaveCount(0);
	}
	await ed.close();
	await page.waitForTimeout(2_500); // one more autosave interval
	await page.reload();
	await expect(page.locator('[name="sections.0.heading"]')).toHaveValue(text);
	await expect(page.locator('[name="sections.1.heading"]')).toHaveValue(text.toUpperCase());
	ed = await editor.newPage();
});

test('a block someone is in stays put; the others can move, and their typing follows the block', async ({ page }) => {
	const doc = await newPage(page, 'Live blocks');
	await both(page, ed, doc.url);
	for (let i = 0; i < 3; i++) {
		await page.getByRole('button', { name: 'Add block' }).click();
		await page.getByRole('menuitem', { name: 'Hero' }).click();
		await page.locator(`[name="sections.${i}.heading"]`).fill(`Block ${i}`);
	}
	await expect(ed.locator('[name="sections.2.heading"]')).toHaveValue('Block 2');
	await page.getByRole('heading', { level: 1 }).click();
	await ed.locator('[name="sections.1.heading"]').click();
	await expect(page.getByTestId('row-people')).toHaveText(/Priya Rao/);
	await expect(page.getByRole('button', { name: 'Remove row 2' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Move row 2 up' })).toBeDisabled();
	// Remove the block above it: Priya's block is now the first one.
	await page.getByRole('button', { name: 'Remove row 1' }).click();
	await expect(ed.locator('[name$=".heading"]')).toHaveCount(2);
	await ed.keyboard.press('End');
	await ed.keyboard.type(' still typing');
	await expect(page.locator('[name="sections.0.heading"]')).toHaveValue('Block 1 still typing');
	await expect(ed.locator('[name="sections.0.heading"]')).toBeFocused();
});

test('take over a field: the other person is told and can copy their text', async ({ page }) => {
	const doc = await newPage(page, 'Live takeover');
	await both(page, ed, doc.url);
	await title(page).click();
	await title(page).fill(`${doc.name} unfinished`);
	await expect(title(ed)).toHaveValue(`${doc.name} unfinished`);
	await ed.getByRole('button', { name: 'Title: E2E Admin is editing this' }).click();
	const ask = ed.getByRole('dialog', { name: 'E2E Admin is editing this' });
	await expect(ask).toContainText('Last typed less than a minute ago');
	await ask.getByRole('button', { name: 'Cancel' }).click();
	await expect(ask).toHaveCount(0);
	await ed.getByRole('button', { name: 'Title: E2E Admin is editing this' }).click();
	await ask.getByRole('button', { name: 'Take over' }).click();
	await expect(title(ed)).toBeFocused();
	await expect(page.getByTestId('taken-over')).toContainText(`${EDITOR.name} took over Title. Your text was kept.`);
	await expect(field(page, 'title').getByTestId('holder')).toHaveText(EDITOR.name);
	await title(ed).fill(`${doc.name} finished`);
	await expect(title(page)).toHaveValue(`${doc.name} finished`);
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.getByRole('button', { name: 'Copy my text' }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${doc.name} unfinished`);
});

test('a dropped connection pauses editing; afterwards both have everything', async ({ page }) => {
	const doc = await newPage(page, 'Live offline');
	await both(page, ed, doc.url);
	await title(ed).fill(`${doc.name} before`);
	await expect(title(page)).toHaveValue(`${doc.name} before`);
	await editor.setOffline(true);
	await expect(ed.getByTestId('offline')).toBeVisible();
	await expect(ed.locator('#kc-save')).toHaveAttribute('inert', '');
	await expect(here(page)).toHaveCount(0);
	await page.locator('input[name="slug"]').fill('while-away');
	await expect(page.getByTestId('autosave')).toHaveText('Draft saved just now');
	await editor.setOffline(false);
	await expect(ed.getByTestId('offline')).toHaveCount(0, { timeout: 15_000 });
	await expect(ed.locator('input[name="slug"]')).toHaveValue('while-away');
	await expect(title(ed)).toHaveValue(`${doc.name} before`);
	await title(ed).fill(`${doc.name} after`);
	await expect(title(page)).toHaveValue(`${doc.name} after`);
	await expect(ed.getByTestId('conflict')).toHaveCount(0);
});

test('a page without autosave: changes wait in the room, also for someone who comes later', async ({ page }) => {
	const doc = await newPage(page, 'Live manual', 'kitchen-sink');
	await open(page, doc.url);
	await page.locator('[name="summary"]').fill('not saved yet');
	await open(ed, doc.url);
	await expect(ed.locator('[name="summary"]')).toHaveValue('not saved yet');
	await ed.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(ed.getByTestId('saved')).toBeVisible();
	await page.locator('[name="count"]').fill('7');
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.getByTestId('saved')).toBeVisible();
	await expect(page.getByTestId('conflict')).toHaveCount(0);
	await page.reload();
	await expect(page.locator('[name="summary"]')).toHaveValue('not saved yet');
	await expect(page.locator('[name="count"]')).toHaveValue('7');
});

test('rich text and JSON update in place', async ({ page }) => {
	const doc = await newPage(page, 'Live rich', 'kitchen-sink');
	await both(page, ed, doc.url);
	for (const p of [page, ed]) await p.getByRole('tab', { name: 'Rich' }).click();
	const body = (p: Page) => p.locator('[data-path="body"] [contenteditable]');
	await body(page).click();
	await page.keyboard.type('Hello from the admin');
	await expect(body(ed)).toHaveText('Hello from the admin');
	await expect(ed.locator('[data-path="body"]').getByTestId('holder')).toHaveText('E2E Admin');
	await page.getByRole('heading', { level: 1 }).click();
	await body(ed).click();
	await ed.keyboard.press('End');
	await ed.keyboard.type(', and Priya');
	await expect(body(page)).toHaveText('Hello from the admin, and Priya');
	await ed.locator('[name="settings"]').fill('{"a": 1}');
	await expect(page.locator('[name="settings"]')).toHaveValue('{\n  "a": 1\n}');
	await expect(ed.locator('[name="settings"]')).toHaveValue('{"a": 1}');
});

test('a private field never reaches someone who may not read it', async ({ page }) => {
	const doc = await newPage(page, 'Live private', 'kitchen-sink');
	const frames: string[] = [];
	ed.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
	await both(page, ed, doc.url);
	await page.locator('[name="adminNote"]').fill('S3CRET-NOTE');
	await page.locator('[name="summary"]').fill('public part');
	await expect(ed.locator('[name="summary"]')).toHaveValue('public part');
	expect(frames.join('\n')).toContain('public part');
	expect(frames.join('\n')).not.toContain('S3CRET-NOTE');
	expect(frames.join('\n')).not.toContain('adminNote');
	// And the editor's save keeps it.
	await ed.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(ed.getByTestId('saved')).toBeVisible();
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.getByTestId('saved')).toBeVisible();
	await page.reload();
	await expect(page.locator('[name="adminNote"]')).toHaveValue('S3CRET-NOTE');
});

test('pick your own colour', async ({ page }) => {
	const doc = await newPage(page, 'Live colour');
	await both(page, ed, doc.url);
	await ed.getByTestId('account-menu').click();
	const hex = ed.getByLabel('Your colour, hex');
	await expect(hex).toHaveValue(/^#[0-9a-f]{6}$/);
	await hex.fill('nonsense');
	await hex.press('Tab');
	await expect(hex).toHaveValue(/^#[0-9a-f]{6}$/);
	await hex.fill('#FFE066');
	await hex.press('Tab');
	const avatar = here(page).getByLabel(EDITOR.name);
	await expect(avatar).toHaveCSS('background-color', 'rgb(255, 224, 102)');
	await expect(avatar).toHaveCSS('color', 'rgb(0, 0, 0)'); // readable on a light colour
	await ed.reload();
	await ed.getByTestId('account-menu').click();
	await expect(hex).toHaveValue('#ffe066');
});

// Last: it deletes the editor.
test('being deleted ends live editing at once', async ({ page }) => {
	const doc = await newPage(page, 'Live end');
	await both(page, ed, doc.url);
	await title(ed).click();
	await expect(field(page, 'title').getByTestId('holder')).toBeVisible();
	const { origin, pathname } = new URL(editorUrl);
	await page.request.post(`${pathname}?/delete`, { headers: { origin, 'x-sveltekit-action': 'true' }, form: {} });
	await expect(page.getByTestId('holder')).toHaveCount(0);
	await expect(here(page)).toHaveCount(0);
	await expect(ed.getByTestId('offline')).toContainText('You were signed out');
	await expect(ed.locator('#kc-save')).toHaveAttribute('inert', '');
});
