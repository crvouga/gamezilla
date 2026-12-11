import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  LAYOUT_STABILITY_BINDING,
  type LayoutShiftViolation,
} from '@pkgs/layout-stability-shared-ts/layout-stability';
import {
  type BrowserDevice,
  createBrowserRequestHandler,
} from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-server';
import {
  unmeasuredLayout,
  watchChromeLayout,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-layout-watch';
import { fakeDriver, fakeNode, messageField } from './browser-driver.fixture';

const APP = 'http://app.test';

const STILL = {
  status: 'measured',
  documentId: APP,
  cumulative: 0,
  shifts: 0,
  violations: [],
};

function shiftAt(url: string): LayoutShiftViolation {
  return {
    value: 0.0000001,
    atMs: 12,
    url,
    state: 'screen home',
    trigger: null,
    sources: [],
  };
}

async function openedPage(read: unknown, url = `${APP}/home`) {
  const events = new EventTarget();
  const layout = await watchChromeLayout(
    {
      url,
      addEventListener: events.addEventListener.bind(events),
      evaluate: async () => read,
      cdp: async () => ({}),
    },
    APP,
    createHarnessClock().timers
  );
  let closed = false;
  const device: BrowserDevice = {
    view: { url },
    driver: fakeDriver(() => fakeNode(async () => true)),
    layout,
    close: async () => {
      closed = true;
    },
  };
  const replies: unknown[] = [];
  const handler = createBrowserRequestHandler(
    async () => device,
    (reply) => replies.push(reply)
  );
  await handler.handle({ id: 1, open: {} });
  const call = async (target: string, method: string) => {
    await handler.handle({
      id: 2,
      call: { target, path: target === 'node' ? ['x'] : [], method, args: [] },
    });
    return replies.at(-1);
  };
  return {
    call,
    closed: () => closed,
    shift: (payload: string) =>
      events.dispatchEvent(
        new MessageEvent('Runtime.bindingCalled', {
          data: { name: LAYOUT_STABILITY_BINDING, payload },
        })
      ),
  };
}

test('a page that never moves closes cleanly', async () => {
  const page = await openedPage(STILL);
  expect(messageField(await page.call('driver', 'close'), 'error')).toBe(
    undefined
  );
  expect(page.closed()).toBe(true);
});

test('the smallest shift fails the next step and the close, even after the page moved on', async () => {
  const page = await openedPage(STILL);
  page.shift(JSON.stringify(shiftAt(`${APP}/space`)));
  const step = await page.call('node', 'isVisible');
  expect(messageField(step, 'errorName')).toBe('LayoutStabilityError');
  const closing = await page.call('driver', 'close');
  expect(messageField(closing, 'errorName')).toBe('LayoutStabilityError');
  expect(String(messageField(closing, 'error'))).toContain(`${APP}/space`);
  expect(page.closed()).toBe(true);
});

test('a page whose monitor never answered is a failure, not a zero', async () => {
  const page = await openedPage(null);
  const closing = await page.call('driver', 'close');
  expect(messageField(closing, 'errorName')).toBe('LayoutStabilityError');
});

test('an unreadable report is a failure', async () => {
  const page = await openedPage(STILL);
  page.shift('not json');
  expect(messageField(await page.call('driver', 'close'), 'errorName')).toBe(
    'LayoutStabilityError'
  );
});

test('a sign-in provider the app does not draw is not judged', async () => {
  const page = await openedPage(null, 'https://provider.test');
  page.shift(JSON.stringify(shiftAt('https://provider.test/chooser')));
  expect(messageField(await page.call('driver', 'close'), 'error')).toBe(
    undefined
  );
});

test('a browser that cannot measure fails where measuring is required and always says so', async () => {
  const reports: string[] = [];
  const host = (mustMeasure: boolean) =>
    unmeasuredLayout('WebKit', {
      mustMeasure,
      report: (message) => reports.push(message),
    });
  expect(host(true).problems()).toHaveLength(1);
  const local = host(false);
  await local.settle();
  expect(reports).toEqual(['layout stability not measured: WebKit']);
});
