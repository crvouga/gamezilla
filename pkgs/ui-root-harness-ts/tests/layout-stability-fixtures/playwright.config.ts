import { defineConfig } from '@playwright/test';
import storybook from '../../storybook/playwright.config';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.defect.ts',
  outputDir: '../../.cache/layout-stability-fixtures',
  workers: 1,
  retries: 0,
  reporter: [['list'], ['../../storybook/layout-stability-reporter.ts']],
  ...(storybook.projects ? { projects: storybook.projects } : {}),
});
