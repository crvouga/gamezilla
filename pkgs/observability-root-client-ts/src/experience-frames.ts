import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  busyShare,
  createHeartbeat,
  createIdleWatch,
  createOnScreenMinutes,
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

type MemoryPerformance = Performance & {
  measureUserAgentSpecificMemory(): Promise<{ readonly bytes: number }>;
};

function hasUserAgentMemory(
  performance: Performance
): performance is MemoryPerformance {
  return (
    typeof Reflect.get(performance, 'measureUserAgentSpecificMemory') ===
    'function'
  );
}

function usedHeapBytes(performance: Performance): number | undefined {
  const memory: unknown = Reflect.get(performance, 'memory');
  if (typeof memory !== 'object' || memory === null) return undefined;
  if (!('usedJSHeapSize' in memory)) return undefined;
  const used = memory.usedJSHeapSize;
  return typeof used === 'number' && Number.isFinite(used) ? used : undefined;
}

function readMemory(
  window: BrowserWindow,
  record: (bytes: number) => void
): void {
  const { performance } = window;
  if (window.crossOriginIsolated && hasUserAgentMemory(performance)) {
    void performance.measureUserAgentSpecificMemory().then(
      (result) => record(result.bytes),
      () => undefined
    );
    return;
  }
  const used = usedHeapBytes(performance);
  if (used !== undefined) record(used);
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
  const onScreen = createOnScreenMinutes();
  let frames: Span[] = [];
  const seen = (span: Span): void => {
    frames.push(span);
    onScreen.frame(span.duration);
  };
  const observer = observeLongFrames(window, seen);
  const heartbeat = observer === null ? createBusyHeartbeat(args, seen) : null;
  const recordMinute = (longest: number | null): void => {
    if (longest !== null) recordExperience('on-screen-minute', longest);
  };
  const active = (): void => idle.active(args.now());
  const visibility = (): void => {
    if (window.document.visibilityState === 'hidden') {
      idle.hidden();
      heartbeat?.hidden();
      recordMinute(onScreen.hidden(args.now()));
    } else {
      active();
      heartbeat?.shown();
      onScreen.shown(args.now());
    }
  };
  const check = (): void => {
    const at = args.now();
    recordMinute(onScreen.due(at));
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
  const drawing = createResizeDrawing(window, frames);
  const resized = (): void => {
    frames.resized(args.now());
    drawing.schedule();
  };
  const orientation = window.screen?.orientation;
  window.addEventListener('resize', resized);
  orientation?.addEventListener('change', resized);
  return () => {
    drawing.cancel();
    window.removeEventListener('resize', resized);
    orientation?.removeEventListener('change', resized);
  };
}

type ResizeFrames = ReturnType<typeof createResizeFrames>;

function createResizeDrawing(window: BrowserWindow, frames: ResizeFrames) {
  let handle: number | null = null;
  const pump: { draw(at: number): void } = {
    draw: (at) => {
      handle = null;
      const spacing = frames.frame(at);
      if (spacing !== null) recordExperience('resize-frame', spacing);
      if (frames.active(at)) handle = window.requestAnimationFrame(pump.draw);
    },
  };
  return {
    schedule: (): void => {
      handle ??= window.requestAnimationFrame(pump.draw);
    },
    cancel: (): void => {
      if (handle !== null) window.cancelAnimationFrame(handle);
    },
  };
}
