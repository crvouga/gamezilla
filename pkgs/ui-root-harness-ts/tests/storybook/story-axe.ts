import type { Page } from '@playwright/test';
import axe, { type AxeResults, type Result } from 'axe-core';

type AxeRunner = { run(context: Element): Promise<AxeResults> };

export function messageKeyOf(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || !('messageKey' in data))
    return undefined;
  return typeof data.messageKey === 'string' ? data.messageKey : undefined;
}

export function isSeriousViolation(result: Result): boolean {
  return result.impact === 'serious' || result.impact === 'critical';
}

export async function runStoryAxe(page: Page): Promise<AxeResults> {
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async () => {
    function isAxeRunner(value: unknown): value is AxeRunner {
      return (
        typeof value === 'object' &&
        value !== null &&
        'run' in value &&
        typeof value.run === 'function'
      );
    }
    const root = document.querySelector<HTMLElement>('#storybook-root');
    if (!root) throw new Error('Storybook canvas is missing');
    const scanner = 'axe' in window ? window.axe : undefined;
    if (!isAxeRunner(scanner)) throw new Error('axe-core did not load');
    return scanner.run(root);
  });
}
