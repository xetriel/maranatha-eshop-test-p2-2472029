import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL: 'http://localhost:5173',
		screenshot: 'only-on-failure',
		trace: 'on-first-retry'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	],
	webServer: [
		{
			command: 'bun run --filter api dev',
			cwd: repoRoot,
			url: 'http://localhost:8787/health',
			reuseExistingServer: !process.env.CI,
			timeout: 60_000
		},
		{
			command: 'bun run --filter web dev',
			cwd: repoRoot,
			url: 'http://localhost:5173',
			reuseExistingServer: !process.env.CI,
			timeout: 60_000
		}
	]
});
