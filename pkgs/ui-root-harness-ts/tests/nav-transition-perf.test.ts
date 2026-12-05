import { expect, test } from 'bun:test';
import {
  evaluateNavTransitionPerf,
  LOW_END_MOBILE_NAV_BUDGETS,
} from '../scripts/nav-transition-perf';

test('evaluateNavTransitionPerf passes within low-end mobile frame and latency budgets', () => {
  expect(
    evaluateNavTransitionPerf({
      forwardUpdateMs: 4.2,
      backwardUpdateMs: 3.8,
      rapidInterruptedCount: 2,
      p95FrameMs: 17.1,
      maxFrameMs: 24.0,
      framesOver50Ms: 0,
      maxLongTaskMs: 0,
      stuckNavTransitionAttr: false,
    })
  ).toEqual([]);
});

test('evaluateNavTransitionPerf reports frame pacing, latency, and stuck attribute regressions', () => {
  const failures = evaluateNavTransitionPerf({
    forwardUpdateMs: LOW_END_MOBILE_NAV_BUDGETS.maxUpdateLatencyMs + 5,
    backwardUpdateMs: LOW_END_MOBILE_NAV_BUDGETS.maxUpdateLatencyMs + 2,
    rapidInterruptedCount: 2,
    p95FrameMs: LOW_END_MOBILE_NAV_BUDGETS.maxP95FrameMs + 10,
    maxFrameMs: 85,
    framesOver50Ms: LOW_END_MOBILE_NAV_BUDGETS.maxFramesOver50Ms + 2,
    maxLongTaskMs: LOW_END_MOBILE_NAV_BUDGETS.maxLongTaskMs + 20,
    stuckNavTransitionAttr: true,
  });
  expect(failures).toHaveLength(6);
});
