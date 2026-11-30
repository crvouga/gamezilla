// @io-wall-ok — the browser's lifecycle, error and Event Timing signals for what a person experiences on this device.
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
  type ExperiencePlatform,
  recordExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  type BrowserWindow,
  type IntervalTimers,
  installIdleExperience,
  installResizeExperience,
} from './experience-frames';
import { installLaunchExperience } from './experience-launch';
import {
  experiencePlatformOf,
  INPUT_DURATION_THRESHOLD_MS,
  unreportedInputs,
} from './experience-rules';
import { RECORDED_INTERACTION_TYPES } from './interaction-timing';

/** The platform of this page: a Capacitor shell's, or the web's. */
export function readExperiencePlatform(): ExperiencePlatform {
  return experiencePlatformOf(
    (globalThis as { Capacitor?: unknown }).Capacitor
  );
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

function createVisit(window: BrowserWindow) {
  let open = true;
  let failed = false;
  let layoutCounted = false;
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
  readonly platform: ExperiencePlatform;
  /** Monotonic: the navigation time origin is `0`, as for `performance.now`. */
  readonly now: () => number;
  readonly timers: IntervalTimers;
}): () => void {
  const { window } = args;
  const document = window.document;
  const launch = installLaunchExperience({ window, now: args.now });
  const inputs = observeInputs(window);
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
  const resumed = (event: Event): void => launch.restored(event.timeStamp);
  const failed = (event: Event): void => {
    if (!benign(event)) visit.failed();
  };
  window.addEventListener('visibilitychange', visibility, true);
  window.addEventListener('pagehide', ended, true);
  window.addEventListener('pageshow', shown);
  window.addEventListener('error', failed);
  window.addEventListener('unhandledrejection', failed);
  document.addEventListener('product-crash', failed);
  // Capacitor's shell announces the app coming back to the front.
  const native = args.platform !== 'web';
  if (native) document.addEventListener('resume', resumed);
  const releaseIdle = installIdleExperience({ ...args });
  const releaseResize = installResizeExperience({ ...args });
  return () => {
    releaseIdle();
    releaseResize();
    inputs?.release();
    launch.release();
    window.removeEventListener('visibilitychange', visibility, true);
    window.removeEventListener('pagehide', ended, true);
    window.removeEventListener('pageshow', shown);
    window.removeEventListener('error', failed);
    window.removeEventListener('unhandledrejection', failed);
    document.removeEventListener('product-crash', failed);
    if (native) document.removeEventListener('resume', resumed);
  };
}
