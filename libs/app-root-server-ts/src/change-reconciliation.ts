import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  createServiceRecorder,
  type ServiceRecorder,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { reconcileMutationReceipts } from '@pkgs/sync-engine-server-ts/reconcile-mutation-receipts';

/**
 * One scheduled pass over recently confirmed changes: each is counted as kept
 * exactly once and in order, or not. A pass that fails is logged and reports
 * nothing; the next one starts where the last that succeeded stopped.
 */
export async function reconcileConfirmedChanges(args: {
  readonly db: Pick<SqlClient, 'query' | 'run'>;
  readonly clock: Clock;
  readonly service?: ServiceRecorder;
}): Promise<void> {
  const service = args.service ?? createServiceRecorder();
  try {
    await reconcileMutationReceipts(args.db, {
      now: args.clock.now,
      report: (verdict) =>
        service.record('change-reconciled', verdict.problems.length === 0),
    });
  } catch (error: unknown) {
    createLogger({ name: 'change-reconciliation', now: args.clock.now }).error(
      'confirmed change reconciliation failed',
      { error }
    );
  }
}
