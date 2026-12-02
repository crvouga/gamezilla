import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { BrowserWindow } from './experience-frames';
import {
  type LoadedResource,
  launchStage,
  startupCodeBytes,
} from './experience-rules';

const OPENED_KEY = 'app.experience.opened';

type Launch = {
  readonly stage: 'cold-launch' | 'relaunch';
  readonly startMs: number;
  readonly loaded: boolean;
};

export type LaunchTracker = {
  readonly usable: (at?: number) => void;
  readonly restored: (atMs: number) => void;
  readonly ended: () => void;
};

type LaunchRegistry = {
  readonly current: LaunchTracker | undefined;
  readonly usableClock: (() => number) | undefined;
  readonly usableBeforeTracker: number | undefined;
};

// The app-usable signal is raised from modules that never see the telemetry
// install, so the registry is one process-wide slot owned by this module.
const launchRegistry = createLaunchRegistry();

function createLaunchRegistry() {
  let state: LaunchRegistry = {
    current: undefined,
    usableClock: undefined,
    usableBeforeTracker: undefined,
  };
  return {
    read: (): LaunchRegistry => state,
    update: (patch: Partial<LaunchRegistry>): void => {
      state = { ...state, ...patch };
    },
  };
}

export function rememberAppUsable(now: () => number): void {
  launchRegistry.update({ usableClock: now });
}

export function markAppUsable(): void {
  const { current, usableClock, usableBeforeTracker } = launchRegistry.read();
  if (current === undefined) {
    launchRegistry.update({
      usableBeforeTracker: usableBeforeTracker ?? usableClock?.(),
    });
    return;
  }
  current.usable();
}

function readOpenedBefore(window: BrowserWindow): boolean {
  try {
    return window.localStorage.getItem(OPENED_KEY) !== null;
  } catch {
    return false;
  }
}

// Best effort: storage can be blocked, so a failed write reports false and
// leaves only this visit's launch classification unremembered.
function rememberOpened(window: BrowserWindow): boolean {
  try {
    window.localStorage.setItem(OPENED_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

function firstPaintMs(window: BrowserWindow): number | null {
  const paint = window.performance
    .getEntriesByName?.('first-contentful-paint', 'paint')
    ?.at(0);
  return paint === undefined ? null : paint.startTime;
}

function loadedResources(
  window: BrowserWindow
): readonly LoadedResource[] | null {
  try {
    return window.performance.getEntriesByType('resource').flatMap(resourceOf);
  } catch {
    return null;
  }
}

function resourceOf(entry: PerformanceEntry): readonly LoadedResource[] {
  const initiatorType: unknown = Reflect.get(entry, 'initiatorType');
  const decodedBodySize: unknown = Reflect.get(entry, 'decodedBodySize');
  if (typeof decodedBodySize !== 'number') return [];
  return [
    {
      name: entry.name,
      initiatorType: typeof initiatorType === 'string' ? initiatorType : '',
      startTime: entry.startTime,
      decodedBodySize,
    },
  ];
}

function recordLoad(window: BrowserWindow, usableAtMs: number): void {
  if (typeof window.PerformancePaintTiming !== 'undefined')
    recordExperience('first-paint', firstPaintMs(window));
  recordExperience(
    'startup-code',
    startupCodeBytes(
      loadedResources(window),
      window.location.origin,
      usableAtMs
    )
  );
}

function initialLaunch(window: BrowserWindow): Launch | null {
  if (window.document.visibilityState === 'hidden') return null;
  return {
    stage: launchStage({
      restored: false,
      openedBefore: readOpenedBefore(window),
    }),
    startMs: 0,
    loaded: true,
  };
}

export function installLaunchExperience(args: {
  readonly window: BrowserWindow;
  readonly now: () => number;
}): LaunchTracker & { readonly release: () => void } {
  const { window } = args;
  let pending: Launch | null = initialLaunch(window);
  let frame: number | null = null;
  const settle = (usableAt?: number): void => {
    frame = null;
    const launch = pending;
    pending = null;
    if (launch === null) return;
    const at = usableAt ?? args.now();
    recordExperience(launch.stage, Math.max(0, at - launch.startMs));
    if (launch.loaded) recordLoad(window, at);
  };
  const tracker: LaunchTracker = {
    usable: (at) => {
      rememberOpened(window);
      if (pending === null || frame !== null) return;
      if (at !== undefined) {
        settle(at);
        return;
      }
      frame = window.requestAnimationFrame(() => settle());
    },
    restored: (atMs) => {
      if (pending !== null) return;
      pending = { stage: 'relaunch', startMs: atMs, loaded: false };
      frame = window.requestAnimationFrame(() => settle());
    },
    ended: () => {
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
        settle();
        return;
      }
      const launch = pending;
      pending = null;
      if (launch !== null) recordExperience(launch.stage, null);
    },
  };
  const earlierUsable = launchRegistry.read().usableBeforeTracker;
  launchRegistry.update({ current: tracker, usableBeforeTracker: undefined });
  if (earlierUsable !== undefined) tracker.usable(earlierUsable);
  return {
    ...tracker,
    release: () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (launchRegistry.read().current === tracker)
        launchRegistry.update({ current: undefined });
    },
  };
}
