import { describe, expect, test } from 'bun:test';
import {
  busyShare,
  createIdleWatch,
  createResizeFrames,
  createScreenTiming,
  experiencePlatformOf,
  launchStage,
  requestOutcome,
  startupCodeBytes,
  unreportedInputs,
} from '@pkgs/observability-root-client-ts/experience-rules';

describe('request outcome', () => {
  test('any answer below 500 is an answer, a refusal included', () => {
    expect(requestOutcome({ kind: 'response', status: 200 }, true)).toBe(true);
    expect(requestOutcome({ kind: 'response', status: 404 }, false)).toBe(true);
    expect(requestOutcome({ kind: 'response', status: 429 }, true)).toBe(true);
    expect(requestOutcome({ kind: 'response', status: 503 }, true)).toBe(false);
  });

  test('a request that never got an answer counts only while online', () => {
    expect(requestOutcome({ kind: 'failed', aborted: false }, true)).toBe(
      false
    );
    expect(
      requestOutcome({ kind: 'failed', aborted: false }, false)
    ).toBeNull();
    expect(requestOutcome({ kind: 'failed', aborted: true }, true)).toBeNull();
  });
});

describe('screen timing', () => {
  test('the first screen belongs to the launch; later ones open, then return', () => {
    let now = 0;
    const screens = createScreenTiming(() => now);
    expect(screens.arrived('/')).toBeNull();
    now = 100;
    screens.leaving();
    now = 160;
    expect(screens.arrived('/more')).toEqual({ stage: 'screen-open', ms: 60 });
    now = 200;
    screens.leaving();
    now = 230;
    expect(screens.arrived('/')).toEqual({ stage: 'screen-return', ms: 30 });
    now = 300;
    screens.leaving();
    now = 520;
    expect(screens.arrived('/more')).toEqual({
      stage: 'screen-return',
      ms: 220,
    });
  });

  test('an arrival nobody navigated to, or the same screen again, is not timed', () => {
    let now = 0;
    const screens = createScreenTiming(() => now);
    screens.arrived('/');
    now = 50;
    expect(screens.arrived('/friends')).toBeNull();
    screens.leaving();
    now = 90;
    expect(screens.arrived('/friends')).toBeNull();
  });

  test('a refused navigation does not lengthen the next one', () => {
    let now = 0;
    const screens = createScreenTiming(() => now);
    screens.arrived('/');
    screens.leaving();
    now = 5_000;
    screens.leaving();
    now = 5_040;
    expect(screens.arrived('/more')?.ms).toBe(40);
  });
});

describe('startup code', () => {
  const origin = 'https://app.example';
  const resource = (
    name: string,
    initiatorType: string,
    decodedBodySize: number,
    startTime = 10
  ) => ({ name, initiatorType, decodedBodySize, startTime });

  test("counts the app's own scripts and styles loaded before it was usable", () => {
    expect(
      startupCodeBytes(
        [
          resource(`${origin}/assets/index-abc.js`, 'script', 900_000),
          resource(`${origin}/assets/index-abc.css`, 'link', 100_000),
          resource(`${origin}/assets/chunk.js?v=1`, 'script', 50_000),
          resource(`${origin}/assets/later.js`, 'script', 400_000, 2_000),
          resource(`${origin}/api/query`, 'fetch', 70_000),
          resource(`${origin}/assets/data.js`, 'fetch', 70_000),
          resource(`${origin}/assets/lazy.js`, 'other', 20_000),
          resource(`${origin}/fonts/sans.woff2`, 'css', 80_000),
          resource('https://cdn.other/lib.js', 'script', 300_000),
        ],
        origin,
        1_500
      )
    ).toBe(1_070_000);
  });

  test('is unknown when the browser reported no resources', () => {
    expect(startupCodeBytes(null, origin, 100)).toBeNull();
    expect(startupCodeBytes([], origin, 100)).toBeNull();
  });
});

test('only a device that has never opened the app launches cold', () => {
  expect(launchStage({ restored: false, openedBefore: false })).toBe(
    'cold-launch'
  );
  expect(launchStage({ restored: false, openedBefore: true })).toBe('relaunch');
  expect(launchStage({ restored: true, openedBefore: false })).toBe('relaunch');
});

test('the platform is the native shell when Capacitor names one', () => {
  expect(experiencePlatformOf(undefined)).toBe('web');
  expect(experiencePlatformOf({ getPlatform: () => 'ios' })).toBe('ios');
  expect(experiencePlatformOf({ getPlatform: () => 'android' })).toBe(
    'android'
  );
  expect(experiencePlatformOf({ getPlatform: () => 'web' })).toBe('web');
  expect(experiencePlatformOf({})).toBe('web');
});

describe('busy share', () => {
  test('overlapping long frames count once, clipped to the minute', () => {
    expect(
      busyShare(
        [
          { startTime: -50, duration: 100 },
          { startTime: 200, duration: 300 },
          { startTime: 400, duration: 200 },
          { startTime: 59_950, duration: 500 },
        ],
        0,
        60_000
      )
    ).toBeCloseTo((50 + 400 + 50) / 60_000, 10);
  });

  test('a quiet minute is zero', () => {
    expect(busyShare([], 0, 60_000)).toBe(0);
  });
});

describe('resize frames', () => {
  test('frames are measured for a second after the latest resize', () => {
    const frames = createResizeFrames();
    frames.resized(1_000);
    expect(frames.frame(1_005)).toBeNull();
    expect(frames.frame(1_021)).toBe(16);
    frames.resized(1_500);
    expect(frames.frame(1_550)).toBe(529);
    expect(frames.active(2_500)).toBe(true);
    expect(frames.frame(2_501)).toBeNull();
    expect(frames.active(2_501)).toBe(false);
  });

  test('a resize after a quiet spell starts a fresh series', () => {
    const frames = createResizeFrames(1_000);
    frames.resized(0);
    frames.frame(10);
    frames.resized(5_000);
    expect(frames.frame(5_010)).toBeNull();
    expect(frames.frame(5_027)).toBe(17);
  });
});

describe('idle watch', () => {
  test('each idle minute is due once, and memory once per spell after five minutes', () => {
    const idle = createIdleWatch();
    idle.active(0);
    expect(idle.due(59_999)).toEqual({ minutes: [], memory: false });
    expect(idle.due(125_000)).toEqual({
      minutes: [
        [0, 60_000],
        [60_000, 120_000],
      ],
      memory: false,
    });
    expect(idle.due(300_000).memory).toBe(true);
    expect(idle.due(400_000).memory).toBe(false);
  });

  test('input starts a new spell; hidden pages are never idle', () => {
    const idle = createIdleWatch();
    idle.active(0);
    idle.active(50_000);
    expect(idle.due(100_000).minutes).toEqual([]);
    expect(idle.due(110_000).minutes).toEqual([[50_000, 110_000]]);
    idle.hidden();
    expect(idle.due(900_000)).toEqual({ minutes: [], memory: false });
    idle.active(900_000);
    expect(idle.due(1_200_000).memory).toBe(true);
  });
});

test('inputs the browser did not report took less than its threshold', () => {
  const dispatched = new Map([
    ['click', 10],
    ['keydown', 4],
  ]);
  const baseline = new Map([['click', 2]]);
  const reported = new Map([
    ['click', 3],
    ['keydown', 4],
  ]);
  expect(unreportedInputs(dispatched, baseline, reported)).toBe(5);
});
