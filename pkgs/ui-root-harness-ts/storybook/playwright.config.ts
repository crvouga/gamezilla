// @io-wall-ok environment
import { defineConfig } from '@playwright/test';
import { storybookTestNetwork } from './network';
import { executablePath } from './renderer';
import { storybookShard } from './shard';

const network = storybookTestNetwork(process.env);
const shard = process.env['STORYBOOK_SHARD'];
const baseURL = `http://${network.host}:${network.port}`;

export default defineConfig({
  testDir: '../tests/storybook',
  testMatch: [
    ...(process.env['STORYBOOK_PATTERN']?.startsWith('space-evidence')
      ? ['**/space-evidence/capture.checks.ts']
      : []),
    ...([
      'screen-art-review',
      'profile-review',
      'game-art-review',
      'navigation-art-review',
      'list-icon-review',
      'empty-art-review',
    ].includes(process.env['STORYBOOK_PATTERN'] ?? '')
      ? ['**/screen-art-review/capture.checks.ts']
      : []),
    ...(process.env['STORYBOOK_PATTERN'] === 'tabletop-review'
      ? ['**/screen-art-review/tabletop.checks.ts']
      : []),
    ...(process.env['STORYBOOK_PATTERN'] === 'mascot-review'
      ? ['**/screen-art-review/mascot.checks.ts']
      : []),
    '**/stories.checks.ts',
    '**/gallery-round-eighteen.checks.ts',
    '**/board-round-four.checks.ts',
    '**/board-round-five.checks.ts',
    '**/board-round-eight.checks.ts',
    '**/word-tiles-round-five.checks.ts',
    '**/integration.checks.ts',
    '**/font-readiness.checks.ts',
    '**/layout-stability.checks.ts',
    '**/essentials.checks.ts',
    '**/game-layout.checks.ts',
    '**/dual-theme-boards.checks.ts',
  ],
  outputDir: '../.cache/storybook-test-results',
  ...(shard ? { shard: storybookShard(shard) } : {}),
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [
    [process.env['CI'] ? 'dot' : 'list'],
    ['./layout-stability-reporter.ts'],
  ],
  updateSnapshots: 'none',
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    contextOptions: { reducedMotion: 'reduce' },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { executablePath } },
    },
  ],
  webServer: {
    command: 'bun static-server.ts',
    url: `${baseURL}/index.json`,
    reuseExistingServer: false,
  },
});
