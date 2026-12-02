import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  captureSyncMeasurement,
  recordUnknownSyncMeasurement,
  SYNC_PERFORMANCE_TARGETS,
  syncPerformanceEnabled,
} from '@pkgs/observability-root-shared-ts/metric-contract';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

type Recovery = {
  readonly scopes: Set<string>;
  readonly originalScopes: Set<string>;
  readonly startedScopes: Set<string>;
  readonly acknowledged: Set<string>;
  pending: Set<string>;
  finish: ((success: boolean) => void) | null;
};

const QUALIFICATION_DEADLINE_MS = Math.max(
  ...SYNC_PERFORMANCE_TARGETS.filter(
    (target) => target.stage === 'reconnect'
  ).map((target) => target.ms)
);

export type ReadBacklog = (clientId: string) => Promise<readonly BacklogRow[]>;

export type RecoveryObservationOptions = {
  readonly timers: Timers;
  readonly uploadsLocally: boolean;
  readonly readBacklog?: ReadBacklog;
};

function backlogReader(
  db: SqlClient,
  options: RecoveryObservationOptions
): ReadBacklog {
  return options.readBacklog ?? ((id) => readBacklog(db, id));
}

type RecoveryContext = {
  current: Recovery | null;
  qualificationTimer: unknown;
  readonly timers: Timers;
  readonly clientId: () => string;
  readonly readRows: ReadBacklog;
};

function clearQualification(ctx: RecoveryContext): void {
  if (ctx.qualificationTimer !== undefined)
    ctx.timers.clearTimeout(ctx.qualificationTimer);
  ctx.qualificationTimer = undefined;
}

function cancelRecovery(ctx: RecoveryContext): void {
  clearQualification(ctx);
  if (ctx.current?.finish === null) recordUnknownSyncMeasurement('reconnect');
  ctx.current?.finish?.(false);
  ctx.current = null;
}

function completeRecovery(ctx: RecoveryContext): void {
  const run = ctx.current;
  if (run === null || run.finish === null) return;
  if (run.pending.size > 0 || run.scopes.size > 0) return;
  run.finish(true);
  ctx.current = null;
}

function rejectUnqualified(ctx: RecoveryContext, run: Recovery): void {
  if (ctx.current !== run) return;
  clearQualification(ctx);
  recordUnknownSyncMeasurement('reconnect');
  ctx.current = null;
}

async function qualifyRecovery(
  ctx: RecoveryContext,
  run: Recovery,
  begin: ReturnType<typeof captureSyncMeasurement>
): Promise<void> {
  try {
    const rows = await ctx.readRows(ctx.clientId());
    if (ctx.current !== run) return;
    if (!isQualifiedBacklog(rows, run.acknowledged)) {
      rejectUnqualified(ctx, run);
      return;
    }
    clearQualification(ctx);
    run.pending = new Set(
      rows.map((row) => row.id).filter((id) => !run.acknowledged.has(id))
    );
    run.finish = begin('reconnect');
    completeRecovery(ctx);
  } catch {
    if (ctx.current !== run) return;
    cancelRecovery(ctx);
  }
}

function startRecovery(
  ctx: RecoveryContext,
  uploadsLocally: boolean,
  scopes: readonly string[]
): void {
  cancelRecovery(ctx);
  if (!syncPerformanceEnabled()) return;
  if (!uploadsLocally) {
    recordUnknownSyncMeasurement('reconnect');
    return;
  }
  const run = recoveryState(scopes);
  ctx.current = run;
  ctx.qualificationTimer = ctx.timers.setTimeout(() => {
    if (ctx.current === run && run.finish === null) cancelRecovery(ctx);
  }, QUALIFICATION_DEADLINE_MS);
  void qualifyRecovery(ctx, run, captureSyncMeasurement());
}

function markScopesStarted(
  ctx: RecoveryContext,
  scopes: readonly string[]
): void {
  for (const scope of scopes)
    if (ctx.current?.scopes.has(scope)) ctx.current.startedScopes.add(scope);
}

function requeueOriginalScopes(run: Recovery | null): void {
  if (run === null) return;
  for (const scope of run.originalScopes) run.scopes.add(scope);
  run.startedScopes.clear();
}

// Returns true when the acknowledgements overflowed and cancelled the run.
function acknowledgeIds(ctx: RecoveryContext, ids: readonly string[]): boolean {
  for (const id of ids) {
    if (ctx.current?.finish === null) ctx.current.acknowledged.add(id);
    if (ctx.current !== null && ctx.current.acknowledged.size > 100) {
      cancelRecovery(ctx);
      return true;
    }
    ctx.current?.pending.delete(id);
  }
  return false;
}

export function createRecoveryObservation(
  db: SqlClient,
  clientId: () => string,
  options: RecoveryObservationOptions
) {
  const ctx: RecoveryContext = {
    current: null,
    qualificationTimer: undefined,
    timers: options.timers,
    clientId,
    readRows: backlogReader(db, options),
  };
  return {
    start: (scopes: readonly string[]) =>
      startRecovery(ctx, options.uploadsLocally, scopes),
    scopesStarted: (scopes: readonly string[]) =>
      markScopesStarted(ctx, scopes),
    scopeSettled(scope: string) {
      if (ctx.current?.startedScopes.has(scope))
        ctx.current.scopes.delete(scope);
      completeRecovery(ctx);
    },
    acknowledged(ids: readonly string[], requiresRepair = false) {
      if (requiresRepair) requeueOriginalScopes(ctx.current);
      if (acknowledgeIds(ctx, ids)) return;
      completeRecovery(ctx);
    },
    retainScopes(scopes: readonly string[]) {
      retainRecoveryScopes(ctx.current, scopes);
      completeRecovery(ctx);
    },
    cancel: () => cancelRecovery(ctx),
  };
}

function recoveryState(scopes: readonly string[]): Recovery {
  return {
    scopes: new Set(scopes),
    originalScopes: new Set(scopes),
    startedScopes: new Set(),
    acknowledged: new Set(),
    pending: new Set(),
    finish: null,
  };
}

export type BacklogRow = { readonly id: string; readonly bytes: number };

function readBacklog(db: SqlClient, clientId: string) {
  return db.query(sql<{ id: string; bytes: number }>`
    SELECT id, 6 * (LENGTH(CAST(args AS BLOB)) + LENGTH(CAST(name AS BLOB))
      + LENGTH(CAST(id AS BLOB)) + LENGTH(CAST(client_id AS BLOB)))
      + 1024 AS bytes
    FROM sync_engine_mutations
    WHERE deleted_at IS NULL AND client_id = ${clientId}
    ORDER BY seq ASC LIMIT 101
  `);
}

function isQualifiedBacklog(
  rows: readonly { id: string; bytes: number }[],
  acknowledged: ReadonlySet<string>
): boolean {
  return (
    rows.length <= 100 &&
    [...acknowledged].every((id) => rows.some((row) => row.id === id)) &&
    rows.every(
      (row) => Number.isFinite(Number(row.bytes)) && Number(row.bytes) >= 0
    ) &&
    rows.reduce((total, row) => total + Number(row.bytes), 0) <= 1024 * 1024
  );
}

function retainRecoveryScopes(run: Recovery | null, scopes: readonly string[]) {
  const retained = new Set(scopes);
  for (const scope of run?.originalScopes ?? []) {
    if (retained.has(scope)) continue;
    run?.scopes.delete(scope);
    run?.originalScopes.delete(scope);
  }
}

export function bindRecoveryScopes(
  runtime: {
    readonly onSubscriptionsChange: (listener: () => void) => () => void;
    readonly listActive: () => readonly { readonly scope: string }[];
  },
  recovery: { readonly retainScopes: (scopes: readonly string[]) => void }
): void {
  runtime.onSubscriptionsChange(() =>
    recovery.retainScopes(runtime.listActive().map((entry) => entry.scope))
  );
}
