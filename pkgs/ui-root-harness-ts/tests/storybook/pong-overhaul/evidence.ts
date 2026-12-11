import type { Page, TestInfo } from '@playwright/test';
import axe from 'axe-core';
import { expect } from '../../../storybook/browser-test';
import { markStorybookHighlightReady, messageKeyOf } from '../axe-support';
import { contrastDiagnostic } from './contrast-diagnostic';
import { logScreenshot, logSummary } from './log-evidence';

export async function openPong(page: Page, state: string) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(markStorybookHighlightReady);
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.goto(
    `/iframe.html?id=screens-games-pong-stage--${state}&viewMode=story&globals=motion:system`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  expect(errors).toEqual([]);
}

async function runAxeOnStory(page: Page) {
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async () => {
    const result = await window.axe.run('#storybook-root');
    return {
      violations: result.violations,
      incomplete: result.incomplete,
      passes: result.passes,
      inapplicable: result.inapplicable,
      testEnvironment: result.testEnvironment,
    };
  });
}

type AxeAudit = Awaited<ReturnType<typeof runAxeOnStory>>;

function contrastReasonsOf(audit: AxeAudit): string[] {
  return [
    ...new Set(
      audit.incomplete
        .filter((rule) => rule.id === 'color-contrast')
        .flatMap((rule) => rule.nodes.flatMap((node) => node.any))
        .map((check) => messageKeyOf(check.data) ?? '')
    ),
  ];
}

function logAudit(name: string, audit: AxeAudit): void {
  logSummary('PONG_AXE', {
    name,
    violations: audit.violations.map((rule) => [
      rule.id,
      rule.impact,
      rule.nodes.length,
    ]),
    incomplete: audit.incomplete.map((rule) => [rule.id, rule.nodes.length]),
    contrastReasons: contrastReasonsOf(audit),
    passes: audit.passes.length,
  });
}

async function attachUnresolvedContrast(
  page: Page,
  info: TestInfo,
  name: string,
  audit: AxeAudit
): Promise<void> {
  const unresolved = audit.incomplete.filter(
    (rule) => rule.id === 'color-contrast'
  );
  if (unresolved.length === 0) return;
  const selectors = unresolved.flatMap((rule) =>
    rule.nodes.flatMap((node) =>
      node.target.filter(
        (target): target is string => typeof target === 'string'
      )
    )
  );
  await info.attach(`${name}-incomplete-contrast-context`, {
    body: JSON.stringify(await contrastDiagnostic(page, selectors), null, 2),
    contentType: 'application/json',
  });
}

export async function recordPong(page: Page, info: TestInfo, name: string) {
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    fullPage: true,
  });
  await logScreenshot(page, name);
  const audit = await runAxeOnStory(page);
  await info.attach(`${name}-accessibility`, {
    body: JSON.stringify(audit, null, 2),
    contentType: 'application/json',
  });
  logAudit(name, audit);
  await attachUnresolvedContrast(page, info, name, audit);
  expect(
    audit.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical'
    )
  ).toEqual([]);
}
