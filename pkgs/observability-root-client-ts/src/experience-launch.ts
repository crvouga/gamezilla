import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { BrowserWindow } from './experience-frames';
import { launchStage, startupCodeBytes } from './experience-rules';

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

let registry: LaunchRegistry = {
  current: undefined,
  usableClock: undefined,
  usableBeforeTracker: undefined,
};

export function rememberAppUsable(now: () => number): void {
  registry = { ...registry, usableClock: now };
}

export function markAppUsable(): void {
  const { current, usableClock, usableBeforeTracker } = registry;
  if (current === undefined) {
    registry = {
      ...registry,
      usableBeforeTracker: usableBeforeTracker ?? usableClock?.(),
    };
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

function rememberOpened(window: BrowserWindow): void {
  try {
    window.localStorage.setItem(OPENED_KEY, '1');
  } catch {}
}

function firstPaintMs(window: BrowserWindow): number | null {
  const paint = window.performance
    .getEntriesByName?.('first-contentful-paint', 'paint')
    ?.at(0);
  return paint === undefined ? null : paint.startTime;
}

function loadedResources(window: BrowserWindow) {
  try {
    return window.performance.getEntriesByType(
      'resource'
    ) as PerformanceResourceTiming[];
  } catch {
    return null;
  }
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
  const earlierUsable = registry.usableBeforeTracker;
  registry = { ...registry, current: tracker, usableBeforeTracker: undefined };
  if (earlierUsable !== undefined) tracker.usable(earlierUsable);
  return {
    ...tracker,
    release: () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (registry.current === tracker)
        registry = { ...registry, current: undefined };
    },
  };
}
