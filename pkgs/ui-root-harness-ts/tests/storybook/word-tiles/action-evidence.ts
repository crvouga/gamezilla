// @io-wall-ok clock timers
import type { Page } from '@playwright/test';
import { test } from '../../../storybook/browser-test';
import { markEvidencePhase } from './evidence';

function waitForTaskSample({
  name,
  start,
}: {
  name: string;
  start: number;
}): Promise<void> {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const samples: unknown = Reflect.get(window, 'wordTilesSamples');
        if (Array.isArray(samples))
          samples.push({
            kind: `task:${name}:state-and-two-frames`,
            duration: performance.now() - start,
            startTime: start,
          });
        resolve();
      })
    );
  });
}

export async function measuredStep(
  page: Page,
  name: string,
  perform: () => Promise<void>
): Promise<void> {
  await test.step(name, async () => {
    await markEvidencePhase(page, `action:${name}`);
    const start = await page.evaluate(() => performance.now());
    await perform();
    await page.evaluate(waitForTaskSample, { name, start });
  });
}
