import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['line'], ['html', { open: 'never' }]],
	use: {
		baseURL: 'http://localhost:4179',
		trace: 'on-first-retry',
	},
	projects: [
		{ name: 'chromium', use: devices['Desktop Chrome'] },
		{ name: 'firefox', use: devices['Desktop Firefox'] },
		{ name: 'webkit', use: devices['Desktop Safari'] },
	],
	webServer: {
		// A production build that uses the compiled package, as users of the library make it
		command: 'vite build e2e/app && vite preview e2e/app --port 4179 --strictPort',
		url: 'http://localhost:4179',
		reuseExistingServer: false,
	},
});
