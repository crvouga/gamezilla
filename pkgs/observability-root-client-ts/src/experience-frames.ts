// @io-wall-ok — observes the browser's long animation frames, display frames, heap size and input for idle and resize measurements.
/**
 * Two measurements of the device's frames: how much of each idle minute the
 * app kept the main thread busy (and how much memory it holds after five idle
 * minutes), and how on time the frames are while the window is resized or the
 * device turned.
 */

import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  busyShare,
  createIdleWatch,
  createResizeFrames,
} from './experience-rules';

const IDLE_CHECK_MS = 10_000;
/** Long frames older than this cannot overlap an idle minute still to report. */
const LONG_FRAME_KEEP_MS = 180_000;
const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/** The page's window with its constructors (`PerformanceObserver`, …). */
export type BrowserWindow = Window & typeof globalThis;

/** The injected interval timers (`@pkgs/clock` `Timers` satisfies this). */
export type IntervalTimers = {
  readonly setInterval: (run: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
};

type Span = { readonly startTime: number; readonly duration: number };

/** Long animation frames, or long tasks where those are all a browser has. */
function observeLongFrames(
  window: BrowserWindow,
  seen: (span: Span) => void
): PerformanceObserver | null {
  const Observer = window.PerformanceObserver;
  if (typeof Observer !== 'function') return null;
  const supported = Observer.supportedEntryTypes ?? [];
  const type = ['long-animation-frame', 'longtask'].find((name) =>
    supported.includes(name)
  );
  if (type === undefined) return null;
  try {
    const observer = new Observer((list) => {
      for (const entry of list.getEntries()) seen(entry);
    });
    observer.observe({ type, buffered: true });
    return observer;
  } catch {
    return null;
  }
}

/**
 * The heap the page holds. Chromium's `performance.memory` answers at once;
 * a cross-origin isolated page can ask for the full measurement instead.
 * Other browsers have neither, and then nothing is recorded: an unknown
 * reading would count every Safari and Firefox idle spell as over budget.
 */
function readMemory(
  window: BrowserWindow,
  record: (bytes: number) => void
): void {
  const performance = window.performance as Performance & {
    memory?: { usedJSHeapSize?: number };
    measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>;
  };
  if (
    window.crossOriginIsolated &&
    typeof performance.measureUserAgentSpecificMemory === 'function'
  ) {
    void performance.measureUserAgentSpecificMemory().then(
      (result) => record(result.bytes),
      () => undefined
    );
    return;
  }
  const used = performance.memory?.usedJSHeapSize;
  if (typeof used === 'number' && Number.isFinite(used)) record(used);
}

/** Idle minutes and idle memory; returns the release. */
export function installIdleExperience(args: {
  readonly window: BrowserWindow;
  readonly now: () => number;
  readonly timers: IntervalTimers;
}): () => void {
  const { window } = args;
  const idle = createIdleWatch();
  let frames: Span[] = [];
  const observer = observeLongFrames(window, (span) => frames.push(span));
  const active = (): void => idle.active(args.now());
  const visibility = (): void => {
    if (window.document.visibilityState === 'hidden') idle.hidden();
    else active();
  };
  const check = (): void => {
    const at = args.now();
    const due = idle.due(at);
    if (observer !== null)
      for (const [start, end] of due.minutes)
        recordExperience('idle-busy', busyShare(frames, start, end));
    frames = frames.filter(
      (span) => span.startTime + span.duration > at - LONG_FRAME_KEEP_MS
    );
    if (due.memory)
      readMemory(window, (bytes) => recordExperience('idle-memory', bytes));
  };
  const options = { capture: true, passive: true } as const;
  for (const type of ACTIVITY) window.addEventListener(type, active, options);
  window.document.addEventListener('visibilitychange', visibility);
  visibility();
  const interval = args.timers.setInterval(check, IDLE_CHECK_MS);
  return () => {
    args.timers.clearInterval(interval);
    observer?.disconnect();
    for (const type of ACTIVITY)
      window.removeEventListener(type, active, options);
    window.document.removeEventListener('visibilitychange', visibility);
  };
}

/** Frame spacing for a second after each resize or turn of the device. */
export function installResizeExperience(args: {
  readonly window: BrowserWindow;
  readonly now: () => number;
}): () => void {
  const { window } = args;
  const frames = createResizeFrames();
  let handle: number | null = null;
  const draw = (at: number): void => {
    handle = null;
    const spacing = frames.frame(at);
    if (spacing !== null) recordExperience('resize-frame', spacing);
    if (frames.active(at)) handle = window.requestAnimationFrame(draw);
  };
  const resized = (): void => {
    frames.resized(args.now());
    handle ??= window.requestAnimationFrame(draw);
  };
  const orientation = window.screen?.orientation;
  window.addEventListener('resize', resized);
  orientation?.addEventListener('change', resized);
  return () => {
    if (handle !== null) window.cancelAnimationFrame(handle);
    window.removeEventListener('resize', resized);
    orientation?.removeEventListener('change', resized);
  };
}
