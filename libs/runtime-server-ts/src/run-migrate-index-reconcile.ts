import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  MIGRATE_RECONCILE_CONFIG,
  resolveConfig,
} from '@pkgs/db-indexes-root-shared-ts/config';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type {
  DbPort,
  ReconcileReport,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';

export const MAX_MIGRATE_RECONCILE_ROUNDS = 64;

export type RunMigrateIndexReconcileArgs = {
  readonly manifest: WorkloadManifest;
  readonly db: DbPort;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly leaseOwner: string;
  readonly deadlineMs?: number;
  readonly maxRounds?: number;
};

type RoundProgress = {
  readonly desired: number;
  readonly completed: number;
  readonly deferred: number;
  readonly remaining: number;
  readonly notes: readonly string[];
};

const NO_PROGRESS: RoundProgress = {
  desired: 0,
  completed: 0,
  deferred: 0,
  remaining: 0,
  notes: [],
};

function progressOf(report: ReconcileReport): RoundProgress {
  return {
    desired: report.plan.desired.length,
    completed: report.completed.length,
    deferred: report.deferred.length,
    remaining: report.remaining.length,
    notes: report.notes,
  };
}

function assertNoFailures(report: ReconcileReport): void {
  if (report.failed.length === 0) return;
  const reasons = report.failed
    .map((f) => `${f.action.name}: ${f.reason}`)
    .join('; ');
  throw new Error(
    `autoidx reconcile failed (${String(report.failed.length)} action(s)): ${reasons}`
  );
}

function isSettled(report: ReconcileReport): boolean {
  return report.remaining.length === 0 && report.deferred.length === 0;
}

function assertProgressed(report: ReconcileReport): void {
  if (report.completed.length > 0) return;
  if (report.leaseHeldElsewhere) {
    throw new Error(
      'autoidx reconcile skipped: another reconciler holds the index lease (a concurrent migrate is running); rerun once it finishes'
    );
  }
  if (report.deferred.length > 0) {
    const deferred = report.deferred
      .map((a) => `${a.kind} ${a.name}`)
      .join(', ');
    throw new Error(
      `autoidx reconcile stuck with deferred actions and no progress: ${deferred}`
    );
  }
  throw new Error(
    `autoidx reconcile made no progress with remaining=${String(report.remaining.length)}`
  );
}

function assertArgs(args: RunMigrateIndexReconcileArgs): void {
  assert.ok(args.manifest !== undefined, 'manifest required');
  assert.ok(args.db !== undefined, 'db required');
  assert.ok(args.clock !== undefined, 'clock required');
}

function assertUnfinished(maxRounds: number, progress: RoundProgress): never {
  throw new Error(
    `autoidx reconcile did not finish after ${String(maxRounds)} rounds ` +
      `(desired=${String(progress.desired)} remaining=${String(progress.remaining)} ` +
      `deferred=${String(progress.deferred)})`
  );
}

export async function runMigrateIndexReconcile(
  args: RunMigrateIndexReconcileArgs
): Promise<void> {
  assertArgs(args);
  const migrateConfig = resolveConfig(MIGRATE_RECONCILE_CONFIG);
  const deadlineMs = args.deadlineMs ?? migrateConfig.defaultDeadlineMs;
  assert.ok(deadlineMs > 0, 'deadlineMs > 0');
  const maxRounds = args.maxRounds ?? MAX_MIGRATE_RECONCILE_ROUNDS;
  assert.ok(maxRounds >= 1, 'maxRounds >= 1');

  let progress = NO_PROGRESS;
  for (let attempt = 0; attempt < maxRounds; attempt += 1) {
    const report = await reconcileIndexes({
      leaseOwner: args.leaseOwner,
      manifest: args.manifest,
      db: args.db,
      clock: args.clock,
      config: MIGRATE_RECONCILE_CONFIG,
      deadlineMs,
    });
    progress = progressOf(report);
    assertNoFailures(report);
    if (isSettled(report)) {
      args.logger.info('autoidx reconcile complete', {
        rounds: attempt + 1,
        ...progress,
      });
      return;
    }
    assertProgressed(report);
  }
  assertUnfinished(maxRounds, progress);
}
