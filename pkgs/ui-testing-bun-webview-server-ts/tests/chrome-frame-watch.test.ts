import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { reviveBrowserError } from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-channel';
import {
  type BrowserDevice,
  createBrowserRequestHandler,
} from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-server';
import {
  FROZEN_FRAME_MS,
  frameMonitorScript,
  LAGGING_FRAME_MS,
  type LongFrame,
  MAIN_THREAD_FRAME_BINDING,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-frame-monitor';
import {
  isMainThreadFreezeError,
  watchChromeFrames,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-frame-watch';
import { watchChromeLayout } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-layout-watch';
import { fakeDriver, fakeNode, messageField } from './browser-driver.fixture';

const APP = 'http://app.test';

const STILL = {
  status: 'measured',
  documentId: APP,
  cumulative: 0,
  shifts: 0,
  violations: [],
};

function frameOf(durationMs: number, url = `${APP}/space`): LongFrame {
  return {
    entryType: 'long-animation-frame',
    url,
    visibility: 'visible',
    atMs: 2_345,
    durationMs,
    blockingMs: durationMs - 50,
    renderMs: 12,
    scripts: [
      {
        invoker: 'TimerHandler:setTimeout',
        invokerType: 'user-callback',
        sourceURL: `${APP}/assets/telemetry.js`,
        sourceFunctionName: 'enqueue',
        sourceCharPosition: 42,
        durationMs: durationMs - 20,
        forcedLayoutMs: 0,
      },
    ],
  };
}

async function openedPage(
  frameMonitor: unknown,
  url = `${APP}/home`,
  reports: string[] = []
) {
  const events = new EventTarget();
  const view = {
    url,
    addEventListener: events.addEventListener.bind(events),
    evaluate: async (script: string) =>
      script.includes('__mainThreadFrames') ? frameMonitor : STILL,
    cdp: async () => ({}),
  };
  const layout = await watchChromeLayout(
    view,
    APP,
    createHarnessClock().timers
  );
  const frames = await watchChromeFrames(view, APP, (message) =>
    reports.push(message)
  );
  let closed = false;
  const device: BrowserDevice = {
    view: { url },
    driver: fakeDriver(() => fakeNode(async () => true)),
    layout,
    frames,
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
    reports,
    closed: () => closed,
    frame: (payload: string) =>
      events.dispatchEvent(
        new MessageEvent('Runtime.bindingCalled', {
          data: { name: MAIN_THREAD_FRAME_BINDING, payload },
        })
      ),
  };
}

test('the hard limit is a tenth of a second and lag starts at fifty milliseconds', () => {
  expect(FROZEN_FRAME_MS).toBe(100);
  expect(LAGGING_FRAME_MS).toBe(50);
});

test('a page whose frames all stay under the limit closes cleanly and reports its worst frame', async () => {
  const page = await openedPage('long-animation-frame');
  page.frame(JSON.stringify(frameOf(99)));
  expect(messageField(await page.call('node', 'isVisible'), 'error')).toBe(
    undefined
  );
  expect(messageField(await page.call('driver', 'close'), 'error')).toBe(
    undefined
  );
  expect(page.closed()).toBe(true);
  expect(page.reports).toEqual([
    `main thread: worst frame 99 ms on ${APP}/space; 1 lagging (>= 50 ms), 0 frozen (>= 100 ms)`,
  ]);
});

test('a frame of a tenth of a second fails the next step and the close, naming the code', async () => {
  const page = await openedPage('long-animation-frame');
  page.frame(JSON.stringify(frameOf(100)));
  const step = await page.call('node', 'isVisible');
  expect(messageField(step, 'errorName')).toBe('MainThreadFreezeError');
  const closing = await page.call('driver', 'close');
  expect(messageField(closing, 'errorName')).toBe('MainThreadFreezeError');
  const message = String(messageField(closing, 'error'));
  expect(message).toContain(`long-animation-frame of 100 ms`);
  expect(message).toContain(
    `script 80 ms: user-callback TimerHandler:setTimeout -> enqueue at ${APP}/assets/telemetry.js:42`
  );
  expect(page.closed()).toBe(true);
});

test('a revived freeze is still recognised across the process boundary', () => {
  expect(
    isMainThreadFreezeError(
      reviveBrowserError('MainThreadFreezeError', 'node x isVisible: froze')
    )
  ).toBe(true);
});

test('a page without the frame monitor is a failure, not a zero', async () => {
  const page = await openedPage(null);
  const closing = await page.call('driver', 'close');
  expect(messageField(closing, 'errorName')).toBe('MainThreadFreezeError');
  expect(String(messageField(closing, 'error'))).toContain(
    'no main-thread frame monitor'
  );
});

test('an unreadable report is a failure', async () => {
  const page = await openedPage('long-animation-frame');
  page.frame('not json');
  expect(messageField(await page.call('driver', 'close'), 'errorName')).toBe(
    'MainThreadFreezeError'
  );
});

test('a sign-in provider the app does not draw is not judged', async () => {
  const page = await openedPage(null, 'https://provider.test');
  page.frame(JSON.stringify(frameOf(400, 'https://provider.test/chooser')));
  expect(messageField(await page.call('driver', 'close'), 'error')).toBe(
    undefined
  );
});

function monitoredPage() {
  const observed: string[] = [];
  const reported: string[] = [];
  const delivery: { deliver: (entries: unknown[]) => void } = {
    deliver: () => undefined,
  };
  class FakeObserver {
    static supportedEntryTypes = ['longtask', 'long-animation-frame'];
    constructor(callback: (list: { getEntries(): unknown[] }) => void) {
      delivery.deliver = (entries) => callback({ getEntries: () => entries });
    }
    observe(options: { type: string; buffered: boolean }): void {
      observed.push(`${options.type}:${String(options.buffered)}`);
    }
  }
  const page: Record<string, unknown> = {
    PerformanceObserver: FakeObserver,
    location: { href: `${APP}/space` },
    document: { visibilityState: 'visible' },
    [MAIN_THREAD_FRAME_BINDING]: (payload: string) => reported.push(payload),
  };
  page['globalThis'] = page;
  return {
    page,
    observed,
    reported,
    deliver: (entries: unknown[]) => delivery.deliver(entries),
  };
}

test('the in-page monitor prefers long animation frames and reports each lagging frame with its scripts', () => {
  const { page, observed, reported, deliver } = monitoredPage();
  runInNewContext(frameMonitorScript(), page);
  runInNewContext(frameMonitorScript(), page);
  expect(observed).toEqual(['long-animation-frame:true']);
  deliver([
    { entryType: 'long-animation-frame', startTime: 10, duration: 30 },
    {
      entryType: 'long-animation-frame',
      startTime: 1_000,
      duration: 240,
      blockingDuration: 190,
      renderStart: 1_200,
      scripts: [
        { sourceURL: 'a.js', duration: 5 },
        {
          invoker: 'Window.onmessage',
          invokerType: 'event-listener',
          sourceURL: 'b.js',
          sourceFunctionName: 'walk',
          sourceCharPosition: 7,
          duration: 200,
          forcedStyleAndLayoutDuration: 0,
        },
      ],
    },
  ]);
  expect(reported).toHaveLength(1);
  const frame: unknown = JSON.parse(reported[0] ?? '');
  expect(frame).toMatchObject({
    entryType: 'long-animation-frame',
    url: `${APP}/space`,
    durationMs: 240,
    blockingMs: 190,
    renderMs: 40,
    scripts: [
      { sourceURL: 'b.js', sourceFunctionName: 'walk', durationMs: 200 },
      { sourceURL: 'a.js', sourceFunctionName: '', durationMs: 5 },
    ],
  });
  expect(runInNewContext('globalThis.__mainThreadFrames', page)).toEqual({
    type: 'long-animation-frame',
    lagging: 1,
    worstMs: 240,
  });
});
