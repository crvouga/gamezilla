// @io-wall-ok clock
import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';

export const PERF_BUDGET_MS = {
  tabSwitchSync: 50,
  tabSwitchFrame: 100,
  routeTransition: 150,
  frozenFrame: 100,
  laggingFrame: 50,
} as const;

export const RENDER_STORM_LIMIT = {
  maxCommitsInWindow: 20,
  windowMs: 100,
} as const;

function wallNow(): number {
  return typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function isDocumentVisible(): boolean {
  return (
    typeof document === 'undefined' || document.visibilityState === 'visible'
  );
}

export function assertTabSwitchSyncBudget(
  startedAtMs: number,
  targetPath: string,
  now: () => number = wallNow
): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled()) return;
  const elapsedMs = now() - startedAtMs;
  check.ok(
    elapsedMs <= PERF_BUDGET_MS.tabSwitchSync,
    'Tab switch synchronous commit exceeded performance budget',
    {
      targetPath,
      elapsedMs,
      budgetMs: PERF_BUDGET_MS.tabSwitchSync,
    }
  );
}

export function assertTabSwitchFrameBudget(
  startedAtMs: number,
  targetPath: string,
  now: () => number = wallNow,
  isVisible: () => boolean = isDocumentVisible
): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled() || !isVisible()) return;
  const elapsedMs = now() - startedAtMs;
  check.ok(
    elapsedMs <= PERF_BUDGET_MS.tabSwitchFrame,
    'Tab switch frame paint exceeded performance budget',
    {
      targetPath,
      elapsedMs,
      budgetMs: PERF_BUDGET_MS.tabSwitchFrame,
    }
  );
}

export function assertRouteTransitionBudget(
  elapsedMs: number,
  targetPath: string,
  isVisible: () => boolean = isDocumentVisible
): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled() || !isVisible()) return;
  check.ok(
    elapsedMs <= PERF_BUDGET_MS.routeTransition,
    'Route navigation exceeded non-blocking performance budget',
    {
      targetPath,
      elapsedMs,
      budgetMs: PERF_BUDGET_MS.routeTransition,
    }
  );
}

export function assertKeepAliveDeckInvariants(state: {
  readonly mountedCount: number;
  readonly previousMountedCount: number;
  readonly totalTabRoutes: number;
  readonly activeCount: number;
  readonly pathname: string;
}): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled()) return;
  check.ok(
    state.activeCount <= 1,
    'Keep-alive tab deck has more than one active tab simultaneously',
    state
  );
  check.ok(
    state.mountedCount <= state.totalTabRoutes,
    'Keep-alive tab deck mounted duplicate tab panes',
    state
  );
  check.ok(
    state.mountedCount >= state.previousMountedCount,
    'Keep-alive tab deck unexpectedly unmounted a visited tab',
    state
  );
}

export function createRenderStormGuard(
  label: string,
  now: () => number = wallNow
): () => void {
  const timestamps: number[] = [];
  return () => {
    const check: Assert = hotAssert();
    if (!check.isEnabled()) return;
    const current = now();
    const cutoff = current - RENDER_STORM_LIMIT.windowMs;
    const count = timestamps.length;
    for (let i = 0; i < count; i++) {
      if ((timestamps[0] ?? 0) >= cutoff) break;
      timestamps.shift();
    }
    timestamps.push(current);
    check.ok(
      timestamps.length <= RENDER_STORM_LIMIT.maxCommitsInWindow,
      `Render storm detected in ${label}`,
      {
        label,
        commitsInWindow: timestamps.length,
        windowMs: RENDER_STORM_LIMIT.windowMs,
        limit: RENDER_STORM_LIMIT.maxCommitsInWindow,
      }
    );
  };
}

type FrameScript = {
  readonly invoker?: string;
  readonly invokerType?: string;
  readonly sourceURL?: string;
  readonly sourceFunctionName?: string;
  readonly sourceCharPosition?: number;
  readonly duration?: number;
  readonly forcedStyleAndLayoutDuration?: number;
};

type BlockingEntry = PerformanceEntry & {
  readonly blockingDuration?: number;
  readonly renderStart?: number;
  readonly styleAndLayoutStart?: number;
  readonly scripts?: readonly FrameScript[];
};

export type LongFrameCallback = (list: {
  getEntries(): readonly PerformanceEntry[];
}) => void;

export type LongFrameObserverClass = {
  new (
    callback: LongFrameCallback
  ): Pick<PerformanceObserver, 'observe' | 'disconnect'>;
  readonly supportedEntryTypes?: readonly string[];
};

function rounded(value: number | undefined): number | undefined {
  return value === undefined || !Number.isFinite(value)
    ? undefined
    : Math.round(value);
}

export type LongFrameDetails = {
  readonly entryType: string;
  readonly name: string;
  readonly durationMs: number;
  readonly blockingMs?: number;
  readonly renderMs?: number;
  readonly scripts: readonly {
    readonly invoker: string;
    readonly invokerType: string;
    readonly sourceURL: string;
    readonly sourceFunctionName: string;
    readonly sourceCharPosition?: number;
    readonly durationMs?: number;
    readonly forcedLayoutMs?: number;
  }[];
};

function describeLongFrame(entry: BlockingEntry): LongFrameDetails {
  const end = entry.startTime + entry.duration;
  const renderStart = entry.renderStart ?? 0;
  const blockingMs = rounded(entry.blockingDuration);
  const renderMs = renderStart > 0 ? rounded(end - renderStart) : undefined;
  const scripts = [...(entry.scripts ?? [])]
    .sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))
    .slice(0, 5)
    .map((script) => {
      const durationMs = rounded(script.duration);
      const forcedLayoutMs = rounded(script.forcedStyleAndLayoutDuration);
      return {
        invoker: script.invoker ?? '',
        invokerType: script.invokerType ?? '',
        sourceURL: script.sourceURL ?? '',
        sourceFunctionName: script.sourceFunctionName ?? '',
        ...(script.sourceCharPosition === undefined ||
        script.sourceCharPosition < 0
          ? {}
          : { sourceCharPosition: script.sourceCharPosition }),
        ...(durationMs === undefined ? {} : { durationMs }),
        ...(forcedLayoutMs === undefined ? {} : { forcedLayoutMs }),
      };
    });
  return {
    entryType: entry.entryType,
    name: entry.name,
    durationMs: Math.round(entry.duration),
    ...(blockingMs === undefined ? {} : { blockingMs }),
    ...(renderMs === undefined ? {} : { renderMs }),
    scripts,
  };
}

function longFrameEntryType(
  Observer: LongFrameObserverClass | undefined
): 'long-animation-frame' | 'longtask' | null {
  const supported = Observer?.supportedEntryTypes;
  if (!Array.isArray(supported)) return null;
  if (supported.includes('long-animation-frame')) return 'long-animation-frame';
  if (supported.includes('longtask')) return 'longtask';
  return null;
}

const lagLog = createLogger({ name: 'main-thread-lag', now: wallNow });

export function installLongTaskPerfAssertion(
  isVisible: () => boolean = isDocumentVisible,
  options: {
    readonly Observer?: LongFrameObserverClass | undefined;
    readonly onLag?: (details: LongFrameDetails) => void;
  } = {}
): () => void {
  const check: Assert = hotAssert();
  const Observer =
    'Observer' in options
      ? options.Observer
      : typeof PerformanceObserver === 'undefined'
        ? undefined
        : PerformanceObserver;
  const type = longFrameEntryType(Observer);
  if (!check.isEnabled() || Observer === undefined || type === null) {
    return () => undefined;
  }
  const onLag =
    options.onLag ??
    ((details) => lagLog.warn('Main thread lagged for a frame', details));
  const observer = new Observer((list) => {
    if (!isVisible()) return;
    const assertActive: Assert = hotAssert();
    for (const entry of list.getEntries()) {
      if (entry.duration < PERF_BUDGET_MS.laggingFrame) continue;
      const details = describeLongFrame(entry);
      assertActive.ok(
        entry.duration < PERF_BUDGET_MS.frozenFrame,
        'Main thread froze: a frame blocked it past the performance budget',
        { ...details, budgetMs: PERF_BUDGET_MS.frozenFrame }
      );
      onLag(details);
    }
  });
  observer.observe({ type, buffered: false });
  return () => observer.disconnect();
}

export function scheduleTabSwitchFrameCheck(
  startedAtMs: number,
  targetPath: string,
  timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>
): () => void {
  if (
    !hotAssert().isEnabled() ||
    typeof PerformanceObserver === 'undefined' ||
    !PerformanceObserver.supportedEntryTypes?.includes('paint')
  ) {
    return () => undefined;
  }
  const handle = timers.setTimeout(() => {
    assertTabSwitchFrameBudget(startedAtMs, targetPath);
  }, 0);
  return () => timers.clearTimeout(handle);
}

export { wallNow as monotonicPerfNow };
