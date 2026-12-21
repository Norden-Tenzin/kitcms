import { defineConfig } from '@playwright/test';

// Layout audit against an app that is already running (./external.spec.ts). Starts no server.
export default defineConfig({
	testDir: '.',
	testMatch: /external\.spec\.ts/,
	globalSetup: './global-setup.ts',
	outputDir: '../test-results/audit',
	reporter: [['list']],
	use: { browserName: 'chromium', actionTimeout: 10_000, navigationTimeout: 20_000 },
});
