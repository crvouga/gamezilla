import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import {
  OUTBOX_DELIVERIES_EXHAUSTED_METRIC,
  OUTBOX_DRAIN_RUNS_METRIC,
  OUTBOX_READY_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/outbox-metrics';

export function countExhaustedOutboxDeliveries(count: number): void {
  if (count <= 0) return;
  createMetric(OUTBOX_DELIVERIES_EXHAUSTED_METRIC)(count, {});
}

const drainRuns = () => createMetric(OUTBOX_DRAIN_RUNS_METRIC);

export async function observeScheduledOutboxDrain<T>(
  drain: () => Promise<T>
): Promise<T> {
  try {
    const result = await drain();
    drainRuns()(1, { 'app.outcome': 'success' });
    return result;
  } catch (error: unknown) {
    drainRuns()(1, { 'app.outcome': 'failure' });
    throw error;
  }
}

export function observeOutboxReadyAge(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
  createMetric(OUTBOX_READY_AGE_METRIC)(elapsedMs / 1000, {});
}
