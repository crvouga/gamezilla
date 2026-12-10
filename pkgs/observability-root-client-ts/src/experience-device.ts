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

function readDeviceOs(window: BrowserWindow): ExperienceOsFamily {
  const navigator = window.navigator;
  return osFamilyOf({
    platform: platformOf(Reflect.get(navigator, 'userAgentData')),
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
}

export function personDeviceOs(
  window: BrowserWindow
): ExperienceOsFamily | undefined {
  if (window.navigator.webdriver === true) return undefined;
  return readDeviceOs(window);
}

function platformOf(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || !('platform' in data))
    return undefined;
  return typeof data.platform === 'string' ? data.platform : undefined;
}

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

const layoutShifts = createLayoutShiftTally();

export function noteLayoutShift(value: number): void {
  if (Number.isFinite(value)) layoutShifts.set(value);
}

function createLayoutShiftTally() {
  let value = 0;
  return {
    set(next: number): void {
      value = next;
    },
    reset(): void {
      value = 0;
    },
    current: (): number => value,
  };
}

function supports(window: BrowserWindow, type: string): boolean {
  return (
    window.PerformanceObserver?.supportedEntryTypes?.includes(type) === true
  );
}

type EventCounts = {
  forEach(run: (count: number, type: string) => void): void;
};

function isEventCounts(value: unknown): value is EventCounts {
  return (
    typeof value === 'object' &&
    value !== null &&
    'forEach' in value &&
    typeof value.forEach === 'function'
  );
}

function dispatchedInputs(window: BrowserWindow): Map<string, number> | null {
  const counts: unknown = Reflect.get(window.performance, 'eventCounts');
  if (!isEventCounts(counts)) return null;
  const types = new Set<string>(RECORDED_INTERACTION_TYPES);
  const dispatched = new Map<string, number>();
  counts.forEach((count, type) => {
    if (types.has(type)) dispatched.set(type, count);
  });
  return dispatched;
}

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
  const options = {
    type: 'event',
    durationThreshold: INPUT_DURATION_THRESHOLD_MS,
  };
  observer.observe(options);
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

function benign(event: Event): boolean {
  return (
    'message' in event &&
    typeof event.message === 'string' &&
    event.message.startsWith('ResizeObserver loop')
  );
}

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
        layoutShifts.reset();
      }
    },
    end: (): boolean => {
      if (!open) return false;
      open = false;
      recordExperience('session', !failed);
      if (layoutMeasured && !layoutCounted) {
        layoutCounted = true;
        recordExperience('layout-shift', layoutShifts.current());
      }
      return true;
    },
  };
}

export function installDeviceExperience(args: {
  readonly window: BrowserWindow;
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
