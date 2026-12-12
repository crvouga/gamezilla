import { describe, expect, test } from 'bun:test';
import {
  busyShare,
  createHeartbeat,
  createIdleWatch,
  createOnScreenMinutes,
  createResizeFrames,
  createScreenTiming,
  inputDelay,
  launchStage,
  osFamilyOf,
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

describe('screen timing while hidden', () => {
  test('a return the app was hidden during is not timed', () => {
    let now = 0;
    const screens = createScreenTiming(() => now);
    screens.arrived('/');
    screens.leaving();
    now = 60;
    screens.arrived('/more');
    now = 100;
    screens.leaving();
    now = 120;
    screens.hidden();
    now = 90_000;
    expect(screens.arrived('/')).toBeNull();
    now = 90_100;
    screens.leaving();
    now = 90_130;
    expect(screens.arrived('/more')).toEqual({
      stage: 'screen-return',
      ms: 30,
    });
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

const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

test.each([
  {
    device: 'iPhone Safari',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    os: 'ios',
  },
  {
    device: 'iPad Safari',
    userAgent:
      'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    os: 'ios',
  },
  {
    device: 'iPadOS Safari asking for desktop sites',
    userAgent: SAFARI_MAC,
    maxTouchPoints: 5,
    os: 'ios',
  },
  {
    device: 'Android Chrome with its client hint',
    platform: 'Android',
    userAgent: ANDROID_CHROME,
    maxTouchPoints: 5,
    os: 'android',
  },
  {
    device: 'Android Chrome without a client hint',
    platform: '',
    userAgent: ANDROID_CHROME,
    maxTouchPoints: 5,
    os: 'android',
  },
  {
    device: 'Windows Chrome on a touch screen',
    platform: 'Windows',
    userAgent: WINDOWS_CHROME,
    maxTouchPoints: 10,
    os: 'desktop',
  },
  {
    device: 'macOS Safari',
    userAgent: SAFARI_MAC,
    maxTouchPoints: 0,
    os: 'desktop',
  },
  {
    device: 'macOS Chrome with its client hint',
    platform: 'macOS',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    maxTouchPoints: 0,
    os: 'desktop',
  },
  {
    device: 'Linux Firefox',
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    maxTouchPoints: 0,
    os: 'desktop',
  },
] as const)('$device runs $os', ({ os, ...device }) => {
  expect(osFamilyOf(device)).toBe(os);
});

describe('heartbeat', () => {
  test('a beat late beyond its period shows the span just before it busy', () => {
    const heartbeat = createHeartbeat(50);
    expect(heartbeat.beat(1_000)).toBeNull();
    expect(heartbeat.beat(1_050)).toBeNull();
    expect(heartbeat.beat(1_249)).toEqual({ startTime: 1_100, duration: 149 });
    expect(heartbeat.beat(1_290)).toBeNull();
  });

  test('ordinary timer jitter is not busy work', () => {
    const heartbeat = createHeartbeat(50);
    heartbeat.beat(0);
    expect(heartbeat.beat(51)).toBeNull();
    expect(heartbeat.beat(150)).toBeNull();
  });

  test('a stopped heartbeat starts afresh, so time off screen is not busy', () => {
    const heartbeat = createHeartbeat(50);
    heartbeat.beat(0);
    heartbeat.stop();
    expect(heartbeat.beat(90_000)).toBeNull();
    expect(heartbeat.beat(90_060)).toBeNull();
    expect(heartbeat.beat(90_170)).toEqual({ startTime: 90_110, duration: 60 });
  });

  test('its spans share an idle minute the way long frames do', () => {
    const heartbeat = createHeartbeat(50);
    const spans = [0, 50, 100, 400, 450, 1_050]
      .map((at) => heartbeat.beat(at))
      .filter((span) => span !== null);
    expect(busyShare(spans, 0, 60_000)).toBe((250 + 550) / 60_000);
  });
});

test('input to paint runs from the event to the paint, unless their clocks differ', () => {
  expect(inputDelay(1_000.5, 1_042)).toBe(41.5);
  expect(inputDelay(1_000, 1_000)).toBe(0);
  expect(inputDelay(1_717_171_717_171, 1_042)).toBeNull();
  expect(inputDelay(Number.NaN, 1_042)).toBeNull();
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

describe('minutes on screen', () => {
  test('each minute reports its longest frame in whole milliseconds', () => {
    const minutes = createOnScreenMinutes(60_000);
    minutes.shown(0);
    minutes.frame(60);
    minutes.frame(99.9);
    expect(minutes.due(59_999)).toBe(null);
    expect(minutes.due(60_000)).toBe(99);
    minutes.frame(100);
    expect(minutes.due(120_000)).toBe(100);
    expect(minutes.due(180_000)).toBe(0);
  });

  test('a device left asleep on screen counts one minute, not hundreds', () => {
    const minutes = createOnScreenMinutes(60_000);
    minutes.shown(0);
    expect(minutes.due(3_600_000)).toBe(0);
    expect(minutes.due(3_600_001)).toBe(null);
  });

  test('hiding the app reports the part minute, and frames while hidden are not counted', () => {
    const minutes = createOnScreenMinutes(60_000);
    minutes.shown(0);
    minutes.frame(240);
    expect(minutes.hidden(5_000)).toBe(240);
    minutes.frame(500);
    expect(minutes.due(120_000)).toBe(null);
    expect(minutes.hidden(130_000)).toBe(null);
    minutes.shown(130_000);
    expect(minutes.hidden(130_000)).toBe(null);
  });

  test('frames are not judged before the app is first shown', () => {
    const minutes = createOnScreenMinutes(60_000);
    minutes.frame(400);
    minutes.shown(10);
    expect(minutes.due(60_010)).toBe(0);
  });
});
