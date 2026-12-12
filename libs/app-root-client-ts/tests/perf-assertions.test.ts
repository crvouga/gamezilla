import { expect, test } from 'bun:test';
import {
  installLongTaskPerfAssertion,
  type LongFrameCallback,
  type LongFrameDetails,
  type LongFrameObserverClass,
} from '@libs/app-root-client-ts/long-frame-assertion';
import {
  assertKeepAliveDeckInvariants,
  assertRouteTransitionBudget,
  assertTabSwitchFrameBudget,
  assertTabSwitchSyncBudget,
  createRenderStormGuard,
  PERF_BUDGET_MS,
  RENDER_STORM_LIMIT,
  scheduleTabSwitchFrameCheck,
} from '@libs/app-root-client-ts/perf-assertions';

function fixedNow(ms: number): () => number {
  return () => ms;
}

test('tab switch sync and frame budgets pass when fast and fail loudly when slow', () => {
  expect(() =>
    assertTabSwitchSyncBudget(100, '/search', fixedNow(105))
  ).not.toThrow();
  expect(() =>
    assertTabSwitchSyncBudget(
      100,
      '/search',
      fixedNow(100 + PERF_BUDGET_MS.tabSwitchSync + 1)
    )
  ).toThrow('Tab switch synchronous commit exceeded performance budget');

  expect(() =>
    assertTabSwitchFrameBudget(100, '/profile', fixedNow(116))
  ).not.toThrow();
  expect(() =>
    assertTabSwitchFrameBudget(
      100,
      '/profile',
      fixedNow(100 + PERF_BUDGET_MS.tabSwitchFrame + 1)
    )
  ).toThrow('Tab switch frame paint exceeded performance budget');
});

test('tab switch paint checks are skipped in a DOM without paint timing', () => {
  let scheduled = false;
  const cancel = scheduleTabSwitchFrameCheck(0, '/profile', {
    setTimeout: () => {
      scheduled = true;
    },
    clearTimeout: () => undefined,
  });

  expect(scheduled).toBe(false);
  cancel();
});

test('route transition budget fails loudly when navigation is blocked', () => {
  expect(() => assertRouteTransitionBudget(12, '/space/s1')).not.toThrow();
  expect(() =>
    assertRouteTransitionBudget(PERF_BUDGET_MS.routeTransition + 1, '/space/s1')
  ).toThrow('Route navigation exceeded non-blocking performance budget');
});

test('keep-alive deck invariants catch duplicate active tabs, duplicate mounts, and unexpected unmounts', () => {
  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 2,
      previousMountedCount: 1,
      totalTabRoutes: 4,
      activeCount: 1,
      pathname: '/search',
    })
  ).not.toThrow();

  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 2,
      previousMountedCount: 2,
      totalTabRoutes: 4,
      activeCount: 2,
      pathname: '/search',
    })
  ).toThrow('more than one active tab');

  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 5,
      previousMountedCount: 4,
      totalTabRoutes: 4,
      activeCount: 1,
      pathname: '/search',
    })
  ).toThrow('duplicate tab panes');

  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 1,
      previousMountedCount: 2,
      totalTabRoutes: 4,
      activeCount: 1,
      pathname: '/',
    })
  ).toThrow('unmounted a visited tab');
});

test('render storm guard allows normal cadence and fails on runaway commits in a window', () => {
  let nowMs = 1000;
  const guard = createRenderStormGuard('TestScreen', () => nowMs);
  for (let i = 0; i < RENDER_STORM_LIMIT.maxCommitsInWindow; i++) {
    guard();
    nowMs += 1;
  }
  expect(() => guard()).toThrow('Render storm detected in TestScreen');

  nowMs += RENDER_STORM_LIMIT.windowMs + 10;
  expect(() => guard()).not.toThrow();
});

function fakeObserver(supportedEntryTypes: readonly string[]) {
  const observed: string[] = [];
  let deliver: ((entries: readonly PerformanceEntry[]) => void) | null = null;
  const Observer: LongFrameObserverClass = class {
    static readonly supportedEntryTypes = supportedEntryTypes;
    constructor(callback: LongFrameCallback) {
      deliver = (entries) => callback({ getEntries: () => [...entries] });
    }
    observe(options: PerformanceObserverInit): void {
      observed.push(options.type ?? '');
    }
    disconnect(): void {
      deliver = null;
    }
  };
  return {
    Observer,
    observed,
    emit: (entries: readonly PerformanceEntry[]) => deliver?.(entries),
  };
}

function frame(
  duration: number,
  extra: Record<string, unknown> = {}
): PerformanceEntry {
  return {
    entryType: 'long-animation-frame',
    name: 'long-animation-frame',
    startTime: 1_000,
    duration,
    toJSON: () => ({}),
    ...extra,
  };
}

test('the freeze budget is a tenth of a second and lag starts at fifty milliseconds', () => {
  expect(PERF_BUDGET_MS.frozenFrame).toBe(100);
  expect(PERF_BUDGET_MS.laggingFrame).toBe(50);
});

test('long animation frames are preferred over long tasks', () => {
  const both = fakeObserver(['longtask', 'long-animation-frame']);
  installLongTaskPerfAssertion(() => true, { Observer: both.Observer })();
  expect(both.observed).toEqual(['long-animation-frame']);

  const tasksOnly = fakeObserver(['longtask']);
  installLongTaskPerfAssertion(() => true, { Observer: tasksOnly.Observer })();
  expect(tasksOnly.observed).toEqual(['longtask']);

  const neither = fakeObserver(['paint']);
  installLongTaskPerfAssertion(() => true, { Observer: neither.Observer })();
  expect(neither.observed).toEqual([]);
});

test('a frame of a tenth of a second fails and names the script that held the thread', () => {
  const fake = fakeObserver(['long-animation-frame']);
  const lagged: number[] = [];
  const dispose = installLongTaskPerfAssertion(() => true, {
    Observer: fake.Observer,
    onLag: (details) => lagged.push(details.durationMs),
  });
  try {
    fake.emit([frame(49), frame(99)]);
    expect(lagged).toEqual([99]);
    expect(() =>
      fake.emit([
        frame(PERF_BUDGET_MS.frozenFrame, {
          blockingDuration: 60,
          renderStart: 1_090,
          scripts: [
            {
              invoker: 'TimerHandler:setTimeout',
              invokerType: 'user-callback',
              sourceURL: 'https://app.example/assets/telemetry.js',
              sourceFunctionName: 'enqueue',
              sourceCharPosition: 42,
              duration: 88,
              forcedStyleAndLayoutDuration: 3,
            },
          ],
        }),
      ])
    ).toThrow('Main thread froze');
  } finally {
    dispose();
  }
});

test('lag details list the longest scripts first with their sources', () => {
  const fake = fakeObserver(['long-animation-frame']);
  const lagged: LongFrameDetails[] = [];
  const dispose = installLongTaskPerfAssertion(() => true, {
    Observer: fake.Observer,
    onLag: (details) => lagged.push(details),
  });
  fake.emit([
    frame(90, {
      blockingDuration: 40,
      renderStart: 1_070,
      scripts: [
        { sourceURL: 'a.js', sourceFunctionName: 'short', duration: 10 },
        {
          invoker: 'Window.onmessage',
          sourceURL: 'b.js',
          sourceFunctionName: 'long',
          duration: 60,
          sourceCharPosition: -1,
        },
      ],
    }),
  ]);
  dispose();
  expect(lagged).toEqual([
    {
      entryType: 'long-animation-frame',
      name: 'long-animation-frame',
      durationMs: 90,
      blockingMs: 40,
      renderMs: 20,
      scripts: [
        {
          invoker: 'Window.onmessage',
          invokerType: '',
          sourceURL: 'b.js',
          sourceFunctionName: 'long',
          durationMs: 60,
        },
        {
          invoker: '',
          invokerType: '',
          sourceURL: 'a.js',
          sourceFunctionName: 'short',
          durationMs: 10,
        },
      ],
    },
  ]);
});

test('frames in a hidden document are not judged', () => {
  const fake = fakeObserver(['long-animation-frame']);
  const dispose = installLongTaskPerfAssertion(() => false, {
    Observer: fake.Observer,
  });
  expect(() => fake.emit([frame(500)])).not.toThrow();
  dispose();
});
