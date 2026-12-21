import { defineConfig } from '@playwright/test';

// Layout audit of any running website, found by crawling (./crawl.spec.ts). Starts no server.
export default defineConfig({
	testDir: '.',
	testMatch: /crawl\.spec\.ts/,
	globalSetup: './crawl-setup.ts',
	outputDir: '../test-results/audit-crawl',
	reporter: [['list']],
	use: { browserName: 'chromium', actionTimeout: 10_000, navigationTimeout: 30_000 },
});
