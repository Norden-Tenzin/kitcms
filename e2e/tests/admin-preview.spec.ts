import { expect, test } from '@playwright/test';
import { hydrated, uid } from './helpers';

test('live preview follows what is typed into a hero block', async ({ page }) => {
	await page.goto('/admin/collections/pages/create');
	await hydrated(page);
	await page.getByLabel('Title').first().fill(uid('E2E preview'));

	// No block with a preview yet: no preview pane.
	await expect(page.getByTestId('preview-pane')).toHaveCount(0);

	await page.getByRole('button', { name: 'Add block' }).click();
	await page.getByRole('menuitem', { name: /Hero/ }).click();
	const pane = page.getByTestId('preview-pane');
	await expect(pane).toBeVisible();
	// The preview renders inside an iframe (a real viewport for the site's media queries).
	const preview = page.frameLocator('[data-testid="preview-frame"]');

	const heading = page.locator('input[name="sections.0.heading"]');
	await heading.fill('First headline');
	await expect(preview.getByRole('heading', { level: 1, name: 'First headline' })).toBeVisible();

	await heading.fill('Second headline');
	await expect(preview.getByRole('heading', { level: 1, name: 'Second headline' })).toBeVisible();
	await expect(preview.getByRole('heading', { name: 'First headline' })).toHaveCount(0);

	await page.locator('textarea[name="sections.0.subheading"]').fill('A sub line');
	await expect(preview.getByText('A sub line')).toBeVisible();

	// Desktop is a 1280px viewport scaled to fit; mobile is 390px. The site's media queries see that width.
	await expect(page.getByTestId('preview-size')).toContainText('1280px');
	expect(
		await preview.locator('html').evaluate((html) => html.ownerDocument.defaultView!.innerWidth),
	).toBe(1280);
	await page.getByTestId('preview-mobile').click();
	await expect(page.getByTestId('preview-size')).toContainText('390px');
	await expect
		.poll(() =>
			preview.locator('html').evaluate((html) => html.ownerDocument.defaultView!.innerWidth),
		)
		.toBe(390);
	await expect(preview.getByText('A sub line')).toBeVisible();

	// Full screen covers the window; Escape leaves it.
	await page.getByTestId('preview-fullscreen').click();
	const viewportSize = page.viewportSize()!;
	await expect.poll(async () => (await pane.boundingBox())?.width).toBe(viewportSize.width);
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('preview-fullscreen')).toHaveAttribute('aria-pressed', 'false');

	// The toggle hides and shows the pane.
	await page.getByTestId('preview-toggle').click();
	await expect(pane).toHaveCount(0);
	await page.getByTestId('preview-toggle').click();
	await expect(pane).toBeVisible();
});
