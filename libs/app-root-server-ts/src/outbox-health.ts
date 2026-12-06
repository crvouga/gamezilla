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

function recordDrain(outcome: 'success' | 'failure'): void {
  createMetric(OUTBOX_DRAIN_RUNS_METRIC)(1, { 'app.outcome': outcome });
}

export async function observeScheduledOutboxDrain<T>(
  drain: () => Promise<T>,
  record = recordDrain
): Promise<T> {
  try {
    const result = await drain();
    record('success');
    return result;
  } catch (error: unknown) {
    record('failure');
    throw error;
  }
}

export function observeOutboxReadyAge(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
  createMetric(OUTBOX_READY_AGE_METRIC)(elapsedMs / 1000, {});
}
