import type { Page } from '@playwright/test';
import { parseNumberList } from '../number-list';

export async function startTiming(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.querySelector('#storybook-root');
    if (!root) throw new Error('Missing canvas');
    const durations: number[] = [];
    root.setAttribute('data-long-tasks', '[]');
    const record = (entries: PerformanceEntry[]): void => {
      durations.push(...entries.map((entry) => entry.duration));
      root.setAttribute('data-long-tasks', JSON.stringify(durations));
    };
    const observer = new PerformanceObserver((list) =>
      record(list.getEntries())
    );
    observer.observe({ type: 'longtask' });
    root.addEventListener(
      'stop-timing',
      () => {
        record(observer.takeRecords());
        observer.disconnect();
      },
      { once: true }
    );
  });
}

export async function finishTiming(page: Page): Promise<number[]> {
  const root = page.locator('#storybook-root');
  await root.evaluate((element) => {
    element.dispatchEvent(new Event('stop-timing'));
  });
  return parseNumberList(await root.getAttribute('data-long-tasks'));
}
