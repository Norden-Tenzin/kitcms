import { expect, test } from '@playwright/test';
import { hydrated, idFromUrl, uid } from './helpers';

// Without live editing (the binding is missing or the room can't be reached), the save check protects both.
test('two people editing the same page: the second save is refused, then can overwrite', async ({ page, context }) => {
	await context.route('**/api/admin/live', (route) => route.fulfill({ status: 404, json: {} }));
	const title = uid('E2E conflict');
	await page.goto('/admin/collections/pages/create');
	await hydrated(page);
	await page.getByLabel('Title').first().fill(title);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page).toHaveURL(/\/collections\/pages\/(?!create)[^/]+$/);
	const url = `/admin/collections/pages/${idFromUrl(page.url(), 'pages')}`;

	const other = await context.newPage();
	await page.goto(url);
	await other.goto(url);
	await hydrated(page);
	await hydrated(other);

	// The first person saves twice: their own saves never conflict.
	for (const suffix of ['theirs', 'theirs again']) {
		await other.getByLabel('Title').first().fill(`${title} ${suffix}`);
		await other.getByRole('button', { name: 'Publish', exact: true }).click();
		await expect(other.getByRole('heading', { level: 1, name: `${title} ${suffix}`, exact: true })).toBeVisible();
		await expect(other.getByTestId('saved')).toBeVisible();
		await expect(other.getByTestId('conflict')).toHaveCount(0);
	}

	await page.getByLabel('Title').first().fill(`${title} mine`);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.getByTestId('conflict')).toBeVisible();
	await expect(page.getByLabel('Title').first()).toHaveValue(`${title} mine`);
	await other.reload();
	await expect(other.getByLabel('Title').first()).toHaveValue(`${title} theirs again`);

	await page.getByRole('button', { name: 'Save mine anyway' }).click();
	await expect(page.getByTestId('saved')).toBeVisible();
	await expect(page.getByTestId('conflict')).toHaveCount(0);
	await other.reload();
	await expect(other.getByLabel('Title').first()).toHaveValue(`${title} mine`);
	await expect(other.getByTestId('doc-status')).toHaveText('Published');
	await other.close();
});

test('after a refused save is fixed and saved, the form shows what was saved', async ({ page }) => {
	const title = uid('E2E taken');
	const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
	const create = async (name: string) => {
		await page.goto('/admin/collections/pages/create');
		await hydrated(page);
		await page.getByLabel('Title').first().fill(name);
		await page.getByRole('button', { name: 'Publish', exact: true }).click();
		await expect(page).toHaveURL(/\/collections\/pages\/(?!create)[^/]+$/);
	};
	await create(title);
	await create(`${title} two`);
	await hydrated(page);

	const field = page.locator('input[name="slug"]');
	await field.fill(slug);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.locator('.kc-field', { has: field })).toContainText('Must be unique');
	await field.fill(`${slug}-free`);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.getByTestId('saved')).toBeVisible();
	await expect(field).toHaveValue(`${slug}-free`);
	await expect(page.locator('.kc-field', { has: field })).not.toContainText('Must be unique');
});
