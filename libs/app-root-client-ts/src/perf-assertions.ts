// @io-wall-ok clock
import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Timers } from '@pkgs/clock-shared-ts/types';

export const PERF_BUDGET_MS = {
  /** Synchronous tab-switch commit must complete well within a single frame. */
  tabSwitchSync: 50,
  /** Visible tab switch from trigger to painted animation frame. */
  tabSwitchFrame: 100,
  /** In-app route transition from leave to first painted frame (never blocked). */
  routeTransition: 150,
  /** Post-opening main-thread long task ceiling while visible. */
  longTask: 250,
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

/**
 * Asserts a synchronous tab-switch update stayed within budget.
 */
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

/**
 * Asserts a visible tab switch painted within budget.
 */
export function assertTabSwitchFrameBudget(
  startedAtMs: number,
  targetPath: string,
  now: () => number = wallNow
): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled() || !isDocumentVisible()) return;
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

/**
 * Asserts an in-app route transition settled within budget (proving navigation
 * was never blocked on lazy chunks or async queries).
 */
export function assertRouteTransitionBudget(
  elapsedMs: number,
  targetPath: string
): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled() || !isDocumentVisible()) return;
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

/**
 * Asserts keep-alive tab deck invariants: at most one active tab, no duplicate
 * mounts, and visited tabs are never unmounted while the layout lives.
 */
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

/**
 * Tracks commits in a sliding window and asserts no reactive render storm occurs.
 */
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

/**
 * Observes browser `longtask` entries after initial app reveal and asserts
 * no visible main-thread freeze exceeds the long-task budget.
 */
export function installLongTaskPerfAssertion(): () => void {
  const check: Assert = hotAssert();
  if (
    !check.isEnabled() ||
    typeof PerformanceObserver === 'undefined' ||
    !Array.isArray(PerformanceObserver.supportedEntryTypes) ||
    !PerformanceObserver.supportedEntryTypes.includes('longtask')
  ) {
    return () => undefined;
  }
  const observer = new PerformanceObserver((list) => {
    if (!isDocumentVisible()) return;
    const assertActive: Assert = hotAssert();
    for (const entry of list.getEntries()) {
      assertActive.ok(
        entry.duration <= PERF_BUDGET_MS.longTask,
        'Main-thread long task exceeded rendering performance budget',
        {
          name: entry.name,
          durationMs: entry.duration,
          budgetMs: PERF_BUDGET_MS.longTask,
        }
      );
    }
  });
  observer.observe({ type: 'longtask', buffered: false });
  return () => observer.disconnect();
}

/**
 * Schedules a next-turn budget assertion for a tab switch and returns a
 * disposer that cancels the pending check.
 */
export function scheduleTabSwitchFrameCheck(
  startedAtMs: number,
  targetPath: string,
  timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>
): () => void {
  if (!hotAssert().isEnabled()) {
    return () => undefined;
  }
  const handle = timers.setTimeout(() => {
    assertTabSwitchFrameBudget(startedAtMs, targetPath);
  }, 0);
  return () => timers.clearTimeout(handle);
}

export { wallNow as monotonicPerfNow };
