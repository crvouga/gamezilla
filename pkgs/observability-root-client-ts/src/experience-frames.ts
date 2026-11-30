// @io-wall-ok

import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  busyShare,
  createHeartbeat,
  createIdleWatch,
  createResizeFrames,
} from './experience-rules';

const IDLE_CHECK_MS = 10_000;
const HEARTBEAT_MS = 50;
const LONG_FRAME_KEEP_MS = 180_000;
const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export type BrowserWindow = Window & typeof globalThis;

export type IntervalTimers = {
  readonly setInterval: (run: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
};

type Span = { readonly startTime: number; readonly duration: number };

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

function createBusyHeartbeat(
  args: { readonly now: () => number; readonly timers: IntervalTimers },
  seen: (span: Span) => void
) {
  const heartbeat = createHeartbeat(HEARTBEAT_MS);
  let interval: unknown = null;
  const stop = (): void => {
    if (interval !== null) args.timers.clearInterval(interval);
    interval = null;
    heartbeat.stop();
  };
  return {
    shown(): void {
      if (interval !== null) return;
      heartbeat.beat(args.now());
      interval = args.timers.setInterval(() => {
        const span = heartbeat.beat(args.now());
        if (span !== null) seen(span);
      }, HEARTBEAT_MS);
    },
    hidden: stop,
  };
}

export function installIdleExperience(args: {
  readonly window: BrowserWindow;
  readonly now: () => number;
  readonly timers: IntervalTimers;
}): () => void {
  const { window } = args;
  const idle = createIdleWatch();
  let frames: Span[] = [];
  const observer = observeLongFrames(window, (span) => frames.push(span));
  const heartbeat =
    observer === null
      ? createBusyHeartbeat(args, (span) => frames.push(span))
      : null;
  const active = (): void => idle.active(args.now());
  const visibility = (): void => {
    if (window.document.visibilityState === 'hidden') {
      idle.hidden();
      heartbeat?.hidden();
    } else {
      active();
      heartbeat?.shown();
    }
  };
  const check = (): void => {
    const at = args.now();
    const due = idle.due(at);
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
    heartbeat?.hidden();
    for (const type of ACTIVITY)
      window.removeEventListener(type, active, options);
    window.document.removeEventListener('visibilitychange', visibility);
  };
}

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
