// @io-wall-ok — reads Paint and Resource Timing, the display's frames and the device's local storage for launch measurements.
/**
 * How long the app takes to become usable each time it is opened or brought
 * back, measured from the browser's navigation time origin (the same clock
 * as `performance.now`) to the first frame after the app's tabs replaced the
 * opening. The product calls {@link markAppUsable} at that moment; until a
 * device recorder is installed it does nothing.
 */

import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { BrowserWindow } from './experience-frames';
import { launchStage, startupCodeBytes } from './experience-rules';

/** Written once the app was usable on this device; its presence makes later loads returns. */
const OPENED_KEY = 'app.experience.opened';

type Launch = {
  readonly stage: 'cold-launch' | 'relaunch';
  readonly startMs: number;
  /** A new document: first paint and startup code are measured with it. */
  readonly loaded: boolean;
};

export type LaunchTracker = {
  /** The app's tabs answer a tap: the pending launch is timed at the next frame. */
  readonly usable: () => void;
  /** The page came back from the back-forward cache, or the native app to the front. */
  readonly restored: (atMs: number) => void;
  /** The visit ended: a launch still waiting never became usable. */
  readonly ended: () => void;
};

let current: LaunchTracker | undefined;

/** The product's tabs answer a tap. Safe to call at any time and more than once. */
export function markAppUsable(): void {
  current?.usable();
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
  } catch {
    // Without storage every load looks like a first opening.
  }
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
  // A browser without Paint Timing records nothing rather than an unknown,
  // which would count every opening on it as slow. With it, a missing first
  // paint is unknown.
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

/**
 * Track this page's launches: the document load (unless it starts hidden, as
 * a tab opened in the background, where nobody waits) and every later return.
 */
export function installLaunchExperience(args: {
  readonly window: BrowserWindow;
  readonly now: () => number;
}): LaunchTracker & { readonly release: () => void } {
  const { window } = args;
  let pending: Launch | null =
    window.document.visibilityState === 'hidden'
      ? null
      : {
          stage: launchStage({
            restored: false,
            openedBefore: readOpenedBefore(window),
          }),
          startMs: 0,
          loaded: true,
        };
  let frame: number | null = null;
  const settle = (): void => {
    frame = null;
    const launch = pending;
    pending = null;
    if (launch === null) return;
    const at = args.now();
    recordExperience(launch.stage, Math.max(0, at - launch.startMs));
    if (launch.loaded) recordLoad(window, at);
  };
  const tracker: LaunchTracker = {
    usable: () => {
      rememberOpened(window);
      if (pending === null || frame !== null) return;
      frame = window.requestAnimationFrame(settle);
    },
    restored: (atMs) => {
      if (pending !== null) return;
      pending = { stage: 'relaunch', startMs: atMs, loaded: false };
      frame = window.requestAnimationFrame(settle);
    },
    ended: () => {
      if (frame !== null) {
        // Usable already, its frame not yet drawn: hidden pages draw none.
        window.cancelAnimationFrame(frame);
        settle();
        return;
      }
      const launch = pending;
      pending = null;
      if (launch !== null) recordExperience(launch.stage, null);
    },
  };
  current = tracker;
  return {
    ...tracker,
    release: () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (current === tracker) current = undefined;
    },
  };
}
