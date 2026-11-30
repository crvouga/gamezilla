// @io-wall-ok — the browser's device identity, lifecycle, error, Event Timing and frame signals for what a person experiences on this device.
/**
 * Installs every device experience measurement the page can take by itself.
 * A visit runs from the page's load (or its return to view) until it leaves
 * the screen; at its end the visit's outcome, its layout stability and any
 * launch still waiting are counted. The page goes hidden before it is
 * unloaded (or killed, on a phone), so hiding is the last reliable moment.
 * Hidden-time listeners run on the window's capture phase, ahead of the
 * telemetry flush the same event triggers.
 */

import {
  type ExperienceOsFamily,
  recordExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  type BrowserWindow,
  type IntervalTimers,
  installIdleExperience,
  installResizeExperience,
} from './experience-frames';
import { installLaunchExperience } from './experience-launch';
import { installInputsToPaint, type PaintSchedulers } from './experience-paint';
import {
  INPUT_DURATION_THRESHOLD_MS,
  osFamilyOf,
  unreportedInputs,
} from './experience-rules';
import { RECORDED_INTERACTION_TYPES } from './interaction-timing';

/** The operating system family of the device this page runs on. */
export function readDeviceOs(window: BrowserWindow): ExperienceOsFamily {
  const navigator = window.navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  return osFamilyOf({
    platform: navigator.userAgentData?.platform,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
}

/**
 * The browser's next animation frame, and the next task after it: a message
 * the page posts to itself runs as a task of its own, unlike a promise.
 */
export function browserPaintSchedulers(window: BrowserWindow): PaintSchedulers {
  const channel = new window.MessageChannel();
  const queued: (() => void)[] = [];
  channel.port1.onmessage = () => queued.shift()?.();
  return {
    frame: (run) => {
      window.requestAnimationFrame(() => run());
    },
    task: (run) => {
      queued.push(run);
      channel.port2.postMessage(null);
    },
  };
}

let layoutShift = 0;

/** The page's cumulative layout shift so far, as Web Vitals computes it. */
export function noteLayoutShift(value: number): void {
  if (Number.isFinite(value)) layoutShift = value;
}

function supports(window: BrowserWindow, type: string): boolean {
  return (
    window.PerformanceObserver?.supportedEntryTypes?.includes(type) === true
  );
}

type EventCounts = {
  forEach(run: (count: number, type: string) => void): void;
};

function dispatchedInputs(window: BrowserWindow): Map<string, number> | null {
  const counts = (window.performance as { eventCounts?: EventCounts })
    .eventCounts;
  if (counts === undefined) return null;
  const types = new Set<string>(RECORDED_INTERACTION_TYPES);
  const dispatched = new Map<string, number>();
  counts.forEach((count, type) => {
    if (types.has(type)) dispatched.set(type, count);
  });
  return dispatched;
}

/**
 * Every tap, click and key press, input to next paint. Event Timing reports
 * only those of 16 ms or more (rounded to 8 ms); the rest are the dispatched
 * count less the reported, each counted at the threshold, so fast inputs are
 * not left out of the share.
 */
function observeInputs(window: BrowserWindow) {
  let baseline = dispatchedInputs(window);
  if (baseline === null || !supports(window, 'event')) return null;
  const reported = new Map<string, number>();
  const take = (entries: readonly PerformanceEntry[]): void => {
    for (const entry of entries) {
      if (!RECORDED_INTERACTION_TYPES.some((type) => type === entry.name))
        continue;
      reported.set(entry.name, (reported.get(entry.name) ?? 0) + 1);
      recordExperience('input', entry.duration);
    }
  };
  const observer = new window.PerformanceObserver((list) =>
    take(list.getEntries())
  );
  observer.observe({
    type: 'event',
    durationThreshold: INPUT_DURATION_THRESHOLD_MS,
  } as PerformanceObserverInit);
  return {
    tally(): void {
      take(observer.takeRecords());
      const dispatched = dispatchedInputs(window) ?? new Map();
      const fast = unreportedInputs(
        dispatched,
        baseline ?? new Map(),
        reported
      );
      for (let index = 0; index < fast; index++)
        recordExperience('input', INPUT_DURATION_THRESHOLD_MS);
      baseline = dispatched;
      reported.clear();
    },
    release: () => observer.disconnect(),
  };
}

/**
 * The browser reports a resize observer that could not deliver every
 * notification in one frame as an error; nothing failed, it delivers them in
 * the next frame.
 */
function benign(event: Event): boolean {
  return (
    'message' in event &&
    typeof event.message === 'string' &&
    event.message.startsWith('ResizeObserver loop')
  );
}

/**
 * Where Event Timing is missing, each input is timed to the next paint by
 * the page itself; where it is present, only Event Timing counts, so no
 * input is counted twice.
 */
function observeInputsToPaint(args: {
  readonly window: BrowserWindow;
  readonly paint: PaintSchedulers;
  readonly now: () => number;
}): (() => void) | null {
  if (supports(args.window, 'event')) return null;
  return installInputsToPaint({
    source: args.window,
    paint: args.paint,
    now: args.now,
    record: (ms) => recordExperience('input', ms),
  });
}

function createVisit(window: BrowserWindow) {
  let open = true;
  let failed = false;
  let layoutCounted = false;
  // Only Chromium reports layout shifts. WebKit and Gecko expose no layout
  // shift entries, and a page cannot tell what moved under a person from
  // anything else it can observe, so there a visit's stability is not
  // recorded at all: an unknown would count every visit as unstable.
  const layoutMeasured = supports(window, 'layout-shift');
  return {
    failed: () => {
      failed = true;
    },
    begin: (newPage: boolean) => {
      open = true;
      failed = false;
      if (newPage) {
        layoutCounted = false;
        layoutShift = 0;
      }
    },
    /** `true` the first time the open visit ends. */
    end: (): boolean => {
      if (!open) return false;
      open = false;
      recordExperience('session', !failed);
      if (layoutMeasured && !layoutCounted) {
        layoutCounted = true;
        recordExperience('layout-shift', layoutShift);
      }
      return true;
    },
  };
}

/** Install the device measurements of this page; returns the release. */
export function installDeviceExperience(args: {
  readonly window: BrowserWindow;
  /** Monotonic: the navigation time origin is `0`, as for `performance.now`. */
  readonly now: () => number;
  readonly timers: IntervalTimers;
  readonly paint: PaintSchedulers;
}): () => void {
  const { window } = args;
  const document = window.document;
  const launch = installLaunchExperience({ window, now: args.now });
  const inputs = observeInputs(window);
  const releasePainted = observeInputsToPaint(args);
  const visit = createVisit(window);
  const ended = (): void => {
    if (!visit.end()) return;
    launch.ended();
    inputs?.tally();
  };
  const visibility = (): void => {
    if (document.visibilityState === 'hidden') ended();
    else visit.begin(false);
  };
  const shown = (event: PageTransitionEvent): void => {
    if (!event.persisted) return;
    visit.begin(true);
    launch.restored(event.timeStamp);
  };
  const failed = (event: Event): void => {
    if (!benign(event)) visit.failed();
  };
  window.addEventListener('visibilitychange', visibility, true);
  window.addEventListener('pagehide', ended, true);
  window.addEventListener('pageshow', shown);
  window.addEventListener('error', failed);
  window.addEventListener('unhandledrejection', failed);
  document.addEventListener('product-crash', failed);
  const releaseIdle = installIdleExperience({ ...args });
  const releaseResize = installResizeExperience({ ...args });
  return () => {
    releaseIdle();
    releaseResize();
    inputs?.release();
    releasePainted?.();
    launch.release();
    window.removeEventListener('visibilitychange', visibility, true);
    window.removeEventListener('pagehide', ended, true);
    window.removeEventListener('pageshow', shown);
    window.removeEventListener('error', failed);
    window.removeEventListener('unhandledrejection', failed);
    document.removeEventListener('product-crash', failed);
  };
}
