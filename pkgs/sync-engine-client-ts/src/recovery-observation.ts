import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  captureSyncMeasurement,
  recordUnknownSyncMeasurement,
  SYNC_PERFORMANCE_TARGETS,
  type SyncMeasurement,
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
  finish: SyncMeasurement | null;
};

type BacklogRow = { readonly id: string; readonly bytes: number };

type ReadBacklog = (clientId: string) => Promise<readonly BacklogRow[]>;

type RecoveryObservation = {
  current: Recovery | null;
  qualificationTimer: unknown;
  readonly readBacklog: ReadBacklog;
  readonly clientId: () => string;
  readonly timers: Timers;
  readonly uploadsLocally: boolean;
};

const QUALIFICATION_DEADLINE_MS = Math.max(
  ...SYNC_PERFORMANCE_TARGETS.filter(
    (target) => target.stage === 'reconnect'
  ).map((target) => target.ms)
);

const MAX_ACKNOWLEDGED_BEFORE_CANCEL = 100;

function clearQualification(state: RecoveryObservation): void {
  if (state.qualificationTimer !== undefined)
    state.timers.clearTimeout(state.qualificationTimer);
  state.qualificationTimer = undefined;
}

function cancelRecovery(state: RecoveryObservation): void {
  clearQualification(state);
  if (state.current?.finish === null) recordUnknownSyncMeasurement('reconnect');
  state.current?.finish?.(false);
  state.current = null;
}

function discardRecovery(state: RecoveryObservation): void {
  clearQualification(state);
  state.current?.finish?.discard();
  state.current = null;
}

function completeRecovery(state: RecoveryObservation): void {
  const run = state.current;
  if (run === null || run.finish === null) return;
  if (run.pending.size > 0 || run.scopes.size > 0) return;
  run.finish(true);
  state.current = null;
}

async function qualifyRecovery(
  state: RecoveryObservation,
  run: Recovery,
  begin: ReturnType<typeof captureSyncMeasurement>
): Promise<void> {
  try {
    const rows = await state.readBacklog(state.clientId());
    if (state.current !== run) return;
    clearQualification(state);
    if (!isQualifiedBacklog(rows, run.acknowledged)) {
      recordUnknownSyncMeasurement('reconnect');
      state.current = null;
      return;
    }
    run.pending = new Set(
      rows.map((row) => row.id).filter((id) => !run.acknowledged.has(id))
    );
    run.finish = begin('reconnect');
    completeRecovery(state);
  } catch {
    if (state.current !== run) return;
    cancelRecovery(state);
  }
}

function startRecovery(
  state: RecoveryObservation,
  scopes: readonly string[]
): void {
  cancelRecovery(state);
  if (!syncPerformanceEnabled()) return;
  if (!state.uploadsLocally) {
    recordUnknownSyncMeasurement('reconnect');
    return;
  }
  const run = recoveryState(scopes);
  state.current = run;
  state.qualificationTimer = state.timers.setTimeout(() => {
    if (state.current === run && run.finish === null) cancelRecovery(state);
  }, QUALIFICATION_DEADLINE_MS);
  void qualifyRecovery(state, run, captureSyncMeasurement());
}

function markScopesStarted(
  state: RecoveryObservation,
  scopes: readonly string[]
): void {
  const run = state.current;
  if (run === null) return;
  for (const scope of scopes) {
    if (run.scopes.has(scope)) run.startedScopes.add(scope);
  }
}

function settleScope(state: RecoveryObservation, scope: string): void {
  const run = state.current;
  if (run?.startedScopes.has(scope)) run.scopes.delete(scope);
  completeRecovery(state);
}

function repairOriginalScopes(run: Recovery): void {
  for (const scope of run.originalScopes) run.scopes.add(scope);
  run.startedScopes.clear();
}

function acknowledgeOne(state: RecoveryObservation, id: string): boolean {
  if (state.current?.finish === null) state.current.acknowledged.add(id);
  if (
    state.current !== null &&
    state.current.acknowledged.size > MAX_ACKNOWLEDGED_BEFORE_CANCEL
  ) {
    cancelRecovery(state);
    return false;
  }
  state.current?.pending.delete(id);
  return true;
}

function acknowledgeRecovery(
  state: RecoveryObservation,
  ids: readonly string[],
  requiresRepair: boolean
): void {
  const run = state.current;
  if (requiresRepair && run !== null) repairOriginalScopes(run);
  for (const id of ids) {
    if (!acknowledgeOne(state, id)) return;
  }
  completeRecovery(state);
}

function retainRecoveryScopesOf(
  state: RecoveryObservation,
  scopes: readonly string[]
): void {
  retainRecoveryScopes(state.current, scopes);
  completeRecovery(state);
}

export function createRecoveryObservation(
  db: SqlClient,
  clientId: () => string,
  options: { readonly timers: Timers; readonly uploadsLocally: boolean }
) {
  const state: RecoveryObservation = {
    current: null,
    qualificationTimer: undefined,
    readBacklog: (id) => readBacklogRows(db, id),
    clientId,
    timers: options.timers,
    uploadsLocally: options.uploadsLocally,
  };
  return {
    start: (scopes: readonly string[]) => startRecovery(state, scopes),
    scopesStarted: (scopes: readonly string[]) =>
      markScopesStarted(state, scopes),
    scopeSettled: (scope: string) => settleScope(state, scope),
    acknowledged: (ids: readonly string[], requiresRepair = false) =>
      acknowledgeRecovery(state, ids, requiresRepair),
    retainScopes: (scopes: readonly string[]) =>
      retainRecoveryScopesOf(state, scopes),
    cancel: () => cancelRecovery(state),
    discard: () => discardRecovery(state),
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

function readBacklogRows(db: SqlClient, clientId: string) {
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
  rows: readonly BacklogRow[],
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
