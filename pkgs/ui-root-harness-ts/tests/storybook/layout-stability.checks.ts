// @io-wall-ok clock timers
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  isLayoutStabilityReading,
  LAYOUT_STABILITY_GLOBAL,
} from '@pkgs/layout-stability-shared-ts/layout-stability';
import type { Browser, Page, PlaywrightWorkerOptions } from '@playwright/test';
import { expect, test } from '../../storybook/browser-test';
import {
  isLayoutGoverned,
  type LayoutStabilityTracker,
  trackBrowserLayout,
} from '../../storybook/layout-stability-tracker';

const STILL = '<main><p id="kept">Kept</p></main>';
const FIXTURES = fileURLToPath(
  new URL('../layout-stability-fixtures/playwright.config.ts', import.meta.url)
);

type Control = {
  readonly page: Page;
  readonly tracker: LayoutStabilityTracker;
};

async function withControl(
  launch: () => Promise<Browser>,
  run: (control: Control) => Promise<void>
): Promise<void> {
  const browser = await launch();
  try {
    const tracker = trackBrowserLayout(browser).begin();
    const page = await browser.newPage();
    await page.route('http://layout.test/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta name="viewport" content="width=device-width"><style>p{height:100px;margin:0;background:green}</style>${STILL}`,
      })
    );
    await page.goto('http://layout.test/first');
    await settlePaint(page);
    await run({ page, tracker });
  } finally {
    await browser.close();
  }
}

function controlBrowser(
  playwright: { chromium: { launch: (options: object) => Promise<Browser> } },
  launchOptions: PlaywrightWorkerOptions['launchOptions']
): () => Promise<Browser> {
  return () => playwright.chromium.launch(launchOptions);
}

async function pushContentDown(page: Page, height = 300): Promise<void> {
  await page.evaluate((px) => {
    const pushed = document.createElement('div');
    pushed.style.height = `${px}px`;
    document.querySelector('main')?.prepend(pushed);
  }, height);
}

async function settlePaint(page: Page): Promise<void> {
  await page.waitForFunction(
    () => performance.getEntriesByType('paint').length > 0
  );
  await settleFrames(page);
}

async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
}

function pushOnNextFrame(): void {
  requestAnimationFrame(pushBlock);
}

function pushBlock(): void {
  const pushed = document.createElement('div');
  pushed.style.height = '300px';
  document.querySelector('main')?.prepend(pushed);
}

function observeReferenceCls(): void {
  const library: unknown = Reflect.get(globalThis, 'webVitals');
  const onCLS: unknown =
    typeof library === 'object' && library !== null
      ? Reflect.get(library, 'onCLS')
      : undefined;
  if (typeof onCLS !== 'function') throw new Error('web-vitals did not load');
  const record = (metric: { value: number }): boolean =>
    Reflect.set(globalThis, 'referenceCls', metric.value);
  Reflect.apply(onCLS, library, [record, { reportAllChanges: true }]);
}

function tamperWithMonitor(name: string): void {
  Reflect.set(globalThis, name, { read: () => null });
  Reflect.deleteProperty(globalThis, name);
  Reflect.set(globalThis, 'PerformanceObserver', undefined);
  Reflect.set(PerformanceEntry.prototype, 'toJSON', () => ({}));
}

function readReferenceCls(): unknown {
  return Reflect.get(globalThis, 'referenceCls');
}

function readMonitor(name: string): unknown {
  const monitor: unknown = Reflect.get(globalThis, name);
  const read: unknown =
    typeof monitor === 'object' && monitor !== null
      ? Reflect.get(monitor, 'read')
      : undefined;
  return typeof read === 'function' ? Reflect.apply(read, monitor, []) : null;
}

test('storybook integration: layout stability accepts a page that stays still', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ tracker }) => {
      await tracker.settle();
      expect(tracker.problems()).toEqual([]);
      expect(tracker.measured()).toBe(1);
    }
  );
});

test('storybook integration: layout stability reports content pushed down, with what moved', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      await pushContentDown(page);
      await tracker.settle();
      expect(tracker.violations()).toHaveLength(1);
      const [violation] = tracker.violations();
      expect(violation?.sources[0]?.element).toContain('p');
      expect(violation?.sources[0]?.current.y).toBe(
        (violation?.sources[0]?.previous.y ?? 0) + 300
      );
    }
  );
});

test('storybook integration: layout stability reports the smallest shift Chrome measures', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      await pushContentDown(page, 4);
      await tracker.settle();
      const [violation] = tracker.violations();
      expect(violation?.value).toBeGreaterThan(0);
      expect(violation?.value).toBeLessThan(0.005);
      expect(tracker.problems()).toHaveLength(1);
    }
  );
});

test('storybook integration: layout stability reports a shift in the last frame before the test ends', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      await page.evaluate(pushOnNextFrame);
      await tracker.settle();
      expect(tracker.violations()).toHaveLength(1);
    }
  );
});

test('storybook integration: layout stability keeps a shift across navigations, page closes and context closes', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      await pushContentDown(page);
      await settleFrames(page);
      await page.evaluate(() => history.pushState(null, '', '/second'));
      await page.goto('http://layout.test/third');
      await tracker.settle();
      expect(tracker.violations()).toHaveLength(1);
      await settlePaint(page);
      await pushContentDown(page);
      await page.close();
      expect(tracker.violations()).toHaveLength(2);
      await page.context().close();
      expect(tracker.violations()).toHaveLength(2);
    }
  );
});

test('storybook integration: layout stability reports a page whose instrumentation is missing', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    async () => {
      const browser = await controlBrowser(playwright, launchOptions)();
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        context.addInitScript = () =>
          Promise.resolve({
            dispose: () => Promise.resolve(),
            [Symbol.asyncDispose]: () => Promise.resolve(),
          });
        return context;
      };
      return browser;
    },
    async ({ tracker }) => {
      await tracker.settle();
      expect(tracker.problems().join()).toContain(
        'no layout stability instrumentation'
      );
    }
  );
});

test('storybook integration: layout stability reports a browser that cannot measure', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    async () => {
      const browser = await controlBrowser(playwright, launchOptions)();
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await context.addInitScript(() => {
          Object.defineProperty(PerformanceObserver, 'supportedEntryTypes', {
            value: ['paint'],
          });
        });
        return context;
      };
      return browser;
    },
    async ({ tracker }) => {
      await tracker.settle();
      expect(tracker.problems().join()).toContain(
        'does not report layout-shift entries'
      );
    }
  );
});

test('storybook integration: layout stability cannot be turned off by the page', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      await page.evaluate(tamperWithMonitor, LAYOUT_STABILITY_GLOBAL);
      await pushContentDown(page);
      await tracker.settle();
      expect(tracker.violations()).toHaveLength(1);
    }
  );
});

test('storybook integration: layout stability agrees with Chrome and with web-vitals', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      const session = await page.context().newCDPSession(page);
      const chrome: number[] = [];
      session.on('PerformanceTimeline.timelineEventAdded', ({ event }) => {
        const shift = event.layoutShiftDetails;
        if (shift && !shift.hadRecentInput) chrome.push(shift.value);
      });
      await session.send('PerformanceTimeline.enable', {
        eventTypes: ['layout-shift'],
      });
      await page.addScriptTag({
        path: fileURLToPath(
          new URL('web-vitals.iife.js', import.meta.resolve('web-vitals'))
        ),
      });
      await page.evaluate(observeReferenceCls);
      for (const height of [40, 90, 300]) {
        await pushContentDown(page, height);
        await settleFrames(page);
      }
      await tracker.settle();
      const reading: unknown = await page.evaluate(
        readMonitor,
        LAYOUT_STABILITY_GLOBAL
      );
      if (!isLayoutStabilityReading(reading) || reading.status !== 'measured')
        throw new Error('the control page was not measured');
      expect(reading.violations.map(({ value }) => value)).toEqual(chrome);
      await expect
        .poll(() => page.evaluate(readReferenceCls))
        .toBe(reading.cumulative);
    }
  );
});

test('storybook integration: layout stability measures a frame that runs no scripts', async ({
  playwright,
  launchOptions,
}) => {
  await withControl(
    controlBrowser(playwright, launchOptions),
    async ({ page, tracker }) => {
      await page.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.srcdoc = '<p style="height:100px;background:green">Kept</p>';
        document.querySelector('main')?.append(frame);
      });
      await expect.poll(() => page.frames().length).toBe(2);
      await settleFrames(page);
      await tracker.settle();
      expect(tracker.problems()).toEqual([]);
      await page.evaluate(() => {
        const inside = document.querySelector('iframe')?.contentDocument;
        const pushed = inside?.createElement('div');
        if (!inside || !pushed) throw new Error('the frame did not load');
        pushed.style.height = '60px';
        inside.body.prepend(pushed);
      });
      await settleFrames(page);
      await tracker.settle();
      expect(tracker.violations()).toHaveLength(1);
    }
  );
});

test("storybook integration: layout stability governs every document except Storybook's own pages", () => {
  for (const url of [
    'http://127.0.0.1:6007/?path=/story/a--b',
    'http://127.0.0.1:6007/iframe.html?id=a--docs&viewMode=docs',
  ])
    expect(isLayoutGoverned(url)).toBe(false);
  for (const url of [
    'http://127.0.0.1:6007/iframe.html?id=a--b',
    'http://127.0.0.1:6007/iframe.html?id=a--b&viewMode=story',
    'https://app.test/iframe.html?viewMode=docs',
    'http://127.0.0.1:6007/iframe.html?id=a--b&path=/story/x',
    'https://app.test/more',
    'about:blank',
  ])
    expect(isLayoutGoverned(url)).toBe(true);
});

test('storybook integration: layout stability fails deliberately defective browser tests', () => {
  const run = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('cli.js', import.meta.resolve('@playwright/test'))),
      'test',
      '-c',
      FIXTURES,
    ],
    { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } }
  );
  expect(run.status, run.stdout).not.toBe(0);
  expect(run.stdout).toContain('4 failed');
  expect(run.stdout).toContain('2 passed');
  expect(run.stdout).toContain('LayoutStabilityError');
  expect(run.stderr).toContain(
    'Tests passed without measuring layout stability'
  );
});
