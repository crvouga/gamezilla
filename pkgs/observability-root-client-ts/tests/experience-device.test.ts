import { afterEach, describe, expect, test } from 'bun:test';
import {
  installDeviceExperience,
  personDeviceOs,
} from '@pkgs/observability-root-client-ts/experience-device';
import type { BrowserWindow } from '@pkgs/observability-root-client-ts/experience-frames';
import {
  markAppUsable,
  rememberAppUsable,
} from '@pkgs/observability-root-client-ts/experience-launch';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';

type Listener = (event: { readonly timeStamp: number }) => void;

function emitter() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
    fire(type: string, timeStamp: number) {
      for (const listener of listeners.get(type) ?? []) listener({ timeStamp });
    },
  };
}

const MAX_FIRINGS_PER_ADVANCE = 1_000_000;

function virtualClock() {
  let now = 0;
  let next = 0;
  const intervals = new Map<
    number,
    { due: number; ms: number; run: () => void }
  >();
  const earliest = () =>
    [...intervals.values()].reduce<{
      due: number;
      ms: number;
      run: () => void;
    } | null>(
      (soonest, interval) =>
        soonest === null || interval.due < soonest.due ? interval : soonest,
      null
    );
  return {
    now: () => now,
    timers: {
      setInterval: (run: () => void, ms: number) => {
        next += 1;
        intervals.set(next, { due: now + ms, ms, run });
        return next;
      },
      clearInterval: (handle: unknown) => {
        if (typeof handle === 'number') intervals.delete(handle);
      },
    },
    block(ms: number) {
      now += ms;
    },
    advanceTo(to: number) {
      for (let fired = 0; fired < MAX_FIRINGS_PER_ADVANCE; fired++) {
        const soonest = earliest();
        if (soonest === null || soonest.due > to) {
          now = Math.max(now, to);
          return;
        }
        now = Math.max(now, soonest.due);
        soonest.due = now + soonest.ms;
        soonest.run();
      }
      throw new Error(`virtual clock advanced past ${to} without settling`);
    },
  };
}

const FAKE_WINDOW_MEMBERS = [
  'addEventListener',
  'removeEventListener',
  'document',
  'PerformanceObserver',
  'performance',
  'localStorage',
  'location',
  'crossOriginIsolated',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;

function isBrowserWindowShape(candidate: object): candidate is BrowserWindow {
  return FAKE_WINDOW_MEMBERS.every((member) => member in candidate);
}

function asBrowserWindow(candidate: object): BrowserWindow {
  if (!isBrowserWindowShape(candidate))
    throw new Error('test window fake lacks a member the code reads');
  return candidate;
}

function fakeWindow(supportedEntryTypes: readonly string[]) {
  const events = emitter();
  const document = { ...emitter(), visibilityState: 'visible' };
  class Observer {
    static readonly supportedEntryTypes = supportedEntryTypes;
    observe() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const window = {
    ...events,
    document,
    PerformanceObserver: Observer,
    performance: {
      getEntriesByName: () => [],
      getEntriesByType: () => [],
    },
    localStorage: { getItem: () => null, setItem: () => undefined },
    location: { origin: 'https://app.example' },
    crossOriginIsolated: false,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => undefined,
  };
  return {
    window: asBrowserWindow(window),
    fire: events.fire,
    hide() {
      document.visibilityState = 'hidden';
      document.fire('visibilitychange', 0);
      events.fire('visibilitychange', 0);
    },
  };
}

function fakePaint() {
  const frames: (() => void)[] = [];
  const tasks: (() => void)[] = [];
  return {
    frames,
    paint: {
      frame: (run: () => void) => frames.push(run),
      task: (run: () => void) => tasks.push(run),
    },
    drawFrame() {
      for (const run of frames.splice(0)) run();
      for (const run of tasks.splice(0)) run();
    },
  };
}

const releases: (() => void)[] = [];
afterEach(() => {
  for (const release of releases.splice(0)) release();
});

function install(supportedEntryTypes: readonly string[]) {
  const clock = virtualClock();
  const counted: string[] = [];
  releases.push(
    installExperience(
      createExperienceRecorder({
        os: 'ios',
        now: clock.now,
        metric: (_value, dimensions) => {
          counted.push(
            `${dimensions['app.experience.target']}:${dimensions['app.outcome']}`
          );
          return true;
        },
      })
    )
  );
  const page = fakeWindow(supportedEntryTypes);
  const painted = fakePaint();
  releases.push(
    installDeviceExperience({
      window: page.window,
      now: clock.now,
      timers: clock.timers,
      paint: painted.paint,
    })
  );
  return { clock, counted, page, painted };
}

const WEBKIT = ['mark', 'measure', 'navigation', 'paint', 'resource'] as const;

describe('a browser without Event Timing or long frames', () => {
  test('times each input from its event to the first task after the next frame', () => {
    const { clock, counted, page, painted } = install(WEBKIT);
    clock.advanceTo(1_000);
    page.fire('pointerdown', 995);
    clock.advanceTo(1_030);
    painted.drawFrame();
    page.fire('click', 1_100);
    clock.advanceTo(1_400);
    painted.drawFrame();
    expect(counted.filter((c) => c.startsWith('input-'))).toEqual([
      'input-fast:good',
      'input-tail:good',
      'input-fast:bad',
      'input-tail:bad',
    ]);
  });

  test('a heartbeat late beyond its period makes an idle minute busy', () => {
    const { clock, counted } = install(WEBKIT);
    clock.advanceTo(20_000);
    clock.block(700);
    clock.advanceTo(60_000);
    expect(counted.filter((c) => c.startsWith('idle-quiet'))).toEqual([
      'idle-quiet:bad',
    ]);
    clock.advanceTo(120_000);
    expect(counted.filter((c) => c.startsWith('idle-quiet'))).toEqual([
      'idle-quiet:bad',
      'idle-quiet:good',
    ]);
  });

  test('records no layout stability and no idle memory, having neither', () => {
    const { clock, counted, page } = install(WEBKIT);
    clock.advanceTo(400_000);
    page.hide();
    expect(counted).toContain('session-without-crash:good');
    expect(counted.some((c) => c.startsWith('layout-stable'))).toBe(false);
    expect(counted.some((c) => c.startsWith('idle-memory'))).toBe(false);
  });
});

describe('minutes on screen in a browser without long frames', () => {
  test('a heartbeat late by a tenth of a second marks the minute on screen as frozen', () => {
    const { clock, counted } = install(WEBKIT);
    clock.advanceTo(20_000);
    clock.block(170);
    clock.advanceTo(60_000);
    expect(counted.filter((c) => c.startsWith('minute-without-'))).toEqual([
      'minute-without-freeze:bad',
      'minute-without-lag:bad',
    ]);
    clock.advanceTo(120_000);
    expect(
      counted.filter((c) => c.startsWith('minute-without-')).slice(2)
    ).toEqual(['minute-without-freeze:good', 'minute-without-lag:good']);
  });

  test('hiding the app counts the part of a minute it was on screen', () => {
    const { clock, counted, page } = install(WEBKIT);
    clock.advanceTo(5_000);
    page.hide();
    expect(counted.filter((c) => c.startsWith('minute-without-'))).toEqual([
      'minute-without-freeze:good',
      'minute-without-lag:good',
    ]);
  });
});

test('where Event Timing and long tasks exist, the page times nothing itself', () => {
  const { clock, counted, page, painted } = install([
    ...WEBKIT,
    'event',
    'longtask',
  ]);
  page.fire('click', 10);
  clock.block(5_000);
  clock.advanceTo(60_000);
  expect(painted.frames).toEqual([]);
  expect(counted).toEqual([
    'minute-without-freeze:good',
    'minute-without-lag:good',
    'idle-quiet:good',
  ]);
});

describe('an app that became usable before telemetry started', () => {
  // regression: launch-measured-from-late-telemetry-start
  test('is measured to the moment it became usable, not to the moment telemetry arrived', () => {
    const clock = virtualClock();
    rememberAppUsable(clock.now);
    clock.advanceTo(1_200);
    markAppUsable();
    clock.advanceTo(2_700);
    const recorded: { stage: string; value: number | boolean | null }[] = [];
    releases.push(
      installExperience({
        record: (stage, value) => recorded.push({ stage, value }),
        begin: () => () => undefined,
        dispose: () => undefined,
      })
    );
    releases.push(
      installDeviceExperience({
        window: fakeWindow(WEBKIT).window,
        now: clock.now,
        timers: clock.timers,
        paint: fakePaint().paint,
      })
    );
    expect(recorded.filter((entry) => entry.stage === 'cold-launch')).toEqual([
      { stage: 'cold-launch', value: 1_200 },
    ]);
  });
});

function deviceDriven(webdriver: boolean | undefined): BrowserWindow {
  return asBrowserWindow({
    ...fakeWindow(WEBKIT).window,
    navigator: {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
      maxTouchPoints: 5,
      ...(webdriver === undefined ? {} : { webdriver }),
    },
  });
}

// regression: automated-browsers-counted-as-people
describe('whose device the experience belongs to', () => {
  test('a browser driven by automation is not a person and records no device experience', () => {
    expect(personDeviceOs(deviceDriven(true))).toBeUndefined();
  });

  test('a person at their device is measured on its platform', () => {
    expect(personDeviceOs(deviceDriven(false))).toBe('ios');
    expect(personDeviceOs(deviceDriven(undefined))).toBe('ios');
  });
});
