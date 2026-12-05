import { expect, test } from 'bun:test';
import {
  assertKeepAliveDeckInvariants,
  assertRouteTransitionBudget,
  assertTabSwitchFrameBudget,
  assertTabSwitchSyncBudget,
  assertViewTransitionUpdateBudget,
  createRenderStormGuard,
  PERF_BUDGET_MS,
  RENDER_STORM_LIMIT,
} from '@libs/app-root-client-ts/perf-assertions';

function fixedNow(ms: number): () => number {
  return () => ms;
}

test('tab switch sync and frame budgets pass when fast and fail loudly when slow', () => {
  expect(() =>
    assertTabSwitchSyncBudget(100, '/search', fixedNow(105))
  ).not.toThrow();
  expect(() =>
    assertTabSwitchSyncBudget(
      100,
      '/search',
      fixedNow(100 + PERF_BUDGET_MS.tabSwitchSync + 1)
    )
  ).toThrow('Tab switch synchronous commit exceeded performance budget');

  expect(() =>
    assertTabSwitchFrameBudget(100, '/profile', fixedNow(116))
  ).not.toThrow();
  expect(() =>
    assertTabSwitchFrameBudget(
      100,
      '/profile',
      fixedNow(100 + PERF_BUDGET_MS.tabSwitchFrame + 1)
    )
  ).toThrow('Tab switch frame paint exceeded performance budget');
});

test('route transition budget fails loudly when navigation is blocked', () => {
  expect(() => assertRouteTransitionBudget(12, '/space/s1')).not.toThrow();
  expect(() =>
    assertRouteTransitionBudget(PERF_BUDGET_MS.routeTransition + 1, '/space/s1')
  ).toThrow('Route navigation exceeded non-blocking performance budget');
});

test('view transition update budget passes within frame budget and fails when slow', () => {
  expect(() => assertViewTransitionUpdateBudget(6, 'forward')).not.toThrow();
  expect(() =>
    assertViewTransitionUpdateBudget(
      PERF_BUDGET_MS.viewTransitionUpdate + 1,
      'forward'
    )
  ).toThrow('View Transition DOM update callback exceeded frame budget');
});

test('keep-alive deck invariants catch duplicate active tabs, duplicate mounts, and unexpected unmounts', () => {
  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 2,
      previousMountedCount: 1,
      totalTabRoutes: 4,
      activeCount: 1,
      pathname: '/search',
    })
  ).not.toThrow();

  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 2,
      previousMountedCount: 2,
      totalTabRoutes: 4,
      activeCount: 2,
      pathname: '/search',
    })
  ).toThrow('more than one active tab');

  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 5,
      previousMountedCount: 4,
      totalTabRoutes: 4,
      activeCount: 1,
      pathname: '/search',
    })
  ).toThrow('duplicate tab panes');

  expect(() =>
    assertKeepAliveDeckInvariants({
      mountedCount: 1,
      previousMountedCount: 2,
      totalTabRoutes: 4,
      activeCount: 1,
      pathname: '/',
    })
  ).toThrow('unmounted a visited tab');
});

test('render storm guard allows normal cadence and fails on runaway commits in a window', () => {
  let nowMs = 1000;
  const guard = createRenderStormGuard('TestScreen', () => nowMs);
  for (let i = 0; i < RENDER_STORM_LIMIT.maxCommitsInWindow; i++) {
    guard();
    nowMs += 1;
  }
  expect(() => guard()).toThrow('Render storm detected in TestScreen');

  nowMs += RENDER_STORM_LIMIT.windowMs + 10;
  expect(() => guard()).not.toThrow();
});
