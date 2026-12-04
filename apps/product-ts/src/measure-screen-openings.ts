// @io-wall-ok timers
import { JOURNEY_WAIT_MS } from '@libs/runtime-harness-ts/journey-gestures';
import type {
  ScreenOpening,
  ScreensOpening,
} from '@libs/runtime-harness-ts/journey-types';
import { monotonicClock } from '@pkgs/clock-shared-ts/wall';
import type { Device } from './live-browser';
import {
  type ScreenOpeningObservation,
  screenOpeningObserverScript,
} from './screen-opening-frames';

const LATE_SHIFT_MS = 300;
const POLL_MS = 40;

type View = Device['view'];

function fieldHasType(
  value: object,
  key: string,
  type: 'number' | 'boolean'
): boolean {
  return typeof Reflect.get(value, key) === type;
}

function isScreenOpeningObservation(
  value: unknown
): value is ScreenOpeningObservation {
  if (typeof value !== 'object' || value === null) return false;
  return (
    fieldHasType(value, 'documentStartedAt', 'number') &&
    fieldHasType(value, 'layoutShift', 'number') &&
    fieldHasType(value, 'settled', 'boolean') &&
    Array.isArray(Reflect.get(value, 'moved'))
  );
}

async function observation(
  view: View
): Promise<ScreenOpeningObservation | undefined> {
  const value: unknown = await view
    .evaluate('globalThis.__observedScreenOpening?.()')
    .catch(() => undefined);
  return isScreenOpeningObservation(value) ? value : undefined;
}

async function currentDocument(view: View): Promise<unknown> {
  return view.evaluate('performance.timeOrigin').catch(() => undefined);
}

async function open(
  view: View,
  url: string
): Promise<ScreenOpeningObservation> {
  const before = await currentDocument(view);
  await view.navigate(url);
  const deadline = monotonicClock.now() + JOURNEY_WAIT_MS;
  let latest: ScreenOpeningObservation | undefined;
  const maxPolls = Math.ceil(JOURNEY_WAIT_MS / POLL_MS);
  for (
    let poll = 0;
    poll < maxPolls && monotonicClock.now() < deadline;
    poll++
  ) {
    latest = await observation(view);
    if (latest !== undefined && latest.documentStartedAt !== before)
      if (latest.settled) break;
    await Bun.sleep(POLL_MS);
  }
  await Bun.sleep(LATE_SHIFT_MS);
  return (
    (await observation(view)) ?? {
      documentStartedAt: 0,
      layoutShift: 0,
      moved: [],
      settled: false,
    }
  );
}

export async function measureScreenOpenings(
  device: Device,
  webOrigin: string,
  paths: readonly string[]
): Promise<ScreensOpening> {
  const { view } = device;
  await view.cdp('Page.bringToFront', {});
  await view.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: screenOpeningObserverScript(),
  });
  for (const path of paths) await open(view, new URL(path, webOrigin).href);
  const openings: ScreenOpening[] = [];
  for (const path of paths) {
    const seen = await open(view, new URL(path, webOrigin).href);
    openings.push({
      path,
      layoutShift: seen.layoutShift,
      moved: [...new Set(seen.moved)],
      settled: seen.settled,
    });
  }
  return { kind: 'browser', openings };
}
