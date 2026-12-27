import { defineConfig, devices } from '@playwright/test';

// Fewer pixels to draw, because CI has no real GPU
const small = { viewport: { width: 300, height: 300 }, deviceScaleFactor: 1 };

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
		{ name: 'chromium', use: { ...devices['Desktop Chrome'], ...small } },
		{
			name: 'firefox',
			use: {
				...devices['Desktop Firefox'],
				...small,
				// Firefox on Linux has no WebGL2 when it is headless, so it needs a (virtual) display
				headless: process.platform !== 'linux',
			},
		},
		{ name: 'webkit', use: { ...devices['Desktop Safari'], ...small } },
	],
	webServer: {
		// A production build that uses the compiled package, as users of the library make it
		command: 'vite build e2e/app && vite preview e2e/app --port 4179 --strictPort',
		url: 'http://localhost:4179',
		reuseExistingServer: false,
	},
});
