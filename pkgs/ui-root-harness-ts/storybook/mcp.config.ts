// @io-wall-ok environment
import { defineConfig } from '@playwright/test';
import { executablePath } from './renderer';
export default defineConfig({
  testDir: '../tests/storybook',
  testMatch: '**/mcp.checks.ts',
  retries: 0,
  reporter: [
    [process.env['CI'] ? 'dot' : 'list'],
    ['./layout-stability-reporter.ts'],
  ],
  outputDir: '../.cache/storybook-mcp-results',
  use: { launchOptions: { executablePath }, baseURL: 'http://127.0.0.1:6008' },
  webServer: {
    command: 'bunx --no-install storybook dev -c . --ci --no-open -p 6008',
    url: 'http://127.0.0.1:6008/index.json',
    reuseExistingServer: false,
  },
});
