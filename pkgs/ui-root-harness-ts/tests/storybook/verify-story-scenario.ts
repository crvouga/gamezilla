import { expect, type Page } from '@playwright/test';
import type { visualScenarios } from '../../storybook/scenarios';
import { expectNoDepthUnderFlatTheme } from './flat-theme-check';
import { isSeriousViolation, runStoryAxe } from './story-axe';

type Scenario = ReturnType<typeof visualScenarios>[number];

export async function verifyStoryScenario(
  page: Page,
  storyId: string,
  scenario: Scenario
): Promise<void> {
  const { width, height, globals } = scenario;
  const globalsParam = Object.entries(globals)
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
  await page.setViewportSize({ width, height });
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.goto(
    `/iframe.html?id=${storyId}&viewMode=story&globals=${globalsParam}`
  );
  await expectStoryRendered(page);
  await expect(page.locator('.sb-errordisplay')).not.toBeVisible();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await page.evaluate(() => document.fonts.ready);
  await expectOneIconFamilyPerList(page);
  const report = await runStoryAxe(page);
  expect(report.violations.filter(isSeriousViolation)).toEqual([]);
  await expectNoDepthUnderFlatTheme(page);
  expect(failures).toEqual([]);
}

async function expectStoryRendered(page: Page): Promise<void> {
  await expect
    .poll(async () =>
      page.locator('#storybook-root').evaluate((root) => {
        const status = root.getAttribute('data-story-status');
        if (status === 'error')
          return `error: ${root.getAttribute('data-story-error') ?? 'Storybook reported a failure'}`;
        return root.getAttribute('data-story-ready') === 'true'
          ? 'success'
          : 'pending';
      })
    )
    .toBe('success');
}

async function expectOneIconFamilyPerList(page: Page): Promise<void> {
  const mixedLists = await page
    .locator('.panel[role="group"], [role="menu"]')
    .evaluateAll((lists) =>
      lists.flatMap((list) => {
        const slots = list.querySelectorAll(
          '[data-slot="row-leading"] > [data-icon-family], [role="menuitem"] > [data-icon-family], [role="menuitem"] > :first-child > [data-icon-family]'
        );
        const families = new Set(
          Array.from(slots)
            .filter(
              (slot) =>
                slot.closest('.panel[role="group"], [role="menu"]') === list
            )
            .map((slot) => slot.getAttribute('data-icon-family'))
        );
        return families.size > 1 ? [list.textContent] : [];
      })
    );
  expect(
    mixedLists,
    'Leading pictures in each list share one icon family'
  ).toEqual([]);
}
