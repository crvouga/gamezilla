import type { Page } from '@playwright/test';
import { expect } from '../../storybook/browser-test';
import type { visualScenarios } from '../../storybook/scenarios';
import { expectNoDepthUnderFlatTheme } from './flat-theme-check';
import { expectUsableGeometry } from './geometry-check';
import { isSeriousViolation, runStoryAxe } from './story-axe';

type Scenario = ReturnType<typeof visualScenarios>[number];

function globalsParamOf(globals: Scenario['globals']): string {
  return Object.entries(globals)
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
}

async function waitForStoryReady(page: Page): Promise<void> {
  const outcome = await page.waitForFunction(
    () => {
      const root = document.getElementById('storybook-root');
      if (root?.getAttribute('data-story-status') === 'error')
        return {
          error:
            root.getAttribute('data-story-error') ??
            'Storybook reported a failure',
        };
      return (
        root?.getAttribute('data-story-ready') === 'true' && { error: null }
      );
    },
    undefined,
    { timeout: 5000 }
  );
  expect(await outcome.jsonValue()).toEqual({ error: null });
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

async function expectNoSeriousAxeViolations(page: Page): Promise<void> {
  const { violations } = await runStoryAxe(page);
  expect(violations.filter(isSeriousViolation)).toEqual([]);
}

export async function verifyStoryScenario(
  page: Page,
  storyId: string,
  scenario: Scenario
): Promise<void> {
  const { width, height, globals } = scenario;
  await page.setViewportSize({ width, height });
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.goto(
    `/iframe.html?id=${storyId}&viewMode=story&globals=${globalsParamOf(globals)}`
  );
  await waitForStoryReady(page);
  await expect(page.locator('.sb-errordisplay')).not.toBeVisible();
  const expectedScheme = globals['theme'] === 'light' ? 'light' : 'dark';
  await expect(page.locator('html')).toHaveCSS('color-scheme', expectedScheme);
  await page.evaluate(() => document.fonts.ready);
  await expectOneIconFamilyPerList(page);
  await expectNoSeriousAxeViolations(page);
  await expectUsableGeometry(page);
  await expectNoDepthUnderFlatTheme(page);
  expect(failures).toEqual([]);
}
