import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import {
  activeSpan,
  observeSync,
  observeSyncNow,
} from '@pkgs/observability-root-shared-ts/span';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type {
  MutationEnv,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  compareCheckpoint,
  raiseScopeCheckpoints,
} from '@pkgs/sync-engine-shared-ts/push-applied';
import { parseStandardSchema } from '@pkgs/sync-engine-shared-ts/standard-schema';
import type {
  QueryRow,
  ResultSnapshotWire,
} from '@pkgs/sync-engine-shared-ts/v2';
import type { SnapshotKind } from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';
import {
  deniedSnapshotWrite,
  entitySnapshotWrite,
  readSnapshotRow,
  resultSnapshotWrite,
  upsertSnapshot,
} from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import { evictRetainedResults } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import {
  type MutationRegistrySource,
  resolveMutationRegistry,
} from './framework-options';
import {
  assertCompleteNewRowImages,
  bindTxToDb,
  isValidTableName,
  mergeTable,
} from './merge-upsert';
import {
  clearOptimisticPeerRows,
  healOptimisticPeerOrphans,
} from './optimistic-peer-rows';
import { replayWithSavepoints } from './replay-savepoint';
import type { TableChangeBus } from './table-change-bus';

export type MergeFullInput = {
  readonly scopeHash: string;
  readonly queryName?: string;
  readonly checkpoint: string;
  readonly hash: string;
  readonly tables: Readonly<Record<string, readonly QueryRow[]>>;
  readonly isCurrent?: () => boolean;
  readonly onRebasedPending?: () => void;
};

export type MergeApplierDeps = {
  readonly db: SqlClient;
  readonly registry: MutationRegistrySource;
  readonly env: MutationEnv;
  readonly bus: TableChangeBus;
  readonly clientId: string;
};

type MergeGate = { chain: Promise<void> };
const mergeGates = new WeakMap<object, MergeGate>();

function mergeGateFor(db: object): MergeGate {
  const existing = mergeGates.get(db);
  if (existing !== undefined) return existing;
  const created: MergeGate = { chain: Promise.resolve() };
  mergeGates.set(db, created);
  return created;
}

export async function withMergeSingleFlight<T>(
  db: object,
  write: () => Promise<T>
): Promise<T> {
  const gate = mergeGateFor(db);
  const previous = gate.chain;
  const ready = observeSync('queue', () => previous);
  const execute = () => observeSync('merge', write);
  const run = ready.then(execute, execute);
  gate.chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export async function isStale(
  tx: SqlClient,
  scopeHash: string,
  checkpoint: string
): Promise<boolean> {
  const meta = await tx.query(sql<{ last_checkpoint: string | null }>`
    SELECT last_checkpoint FROM sync_engine_scope_meta
    WHERE scope_hash = ${scopeHash}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const prev = meta[0]?.last_checkpoint ?? null;
  if (prev === null) return false;
  return compareCheckpoint(checkpoint, prev) <= 0;
}

export async function touchScopeMeta(
  tx: SqlClient,
  input: Pick<MergeFullInput, 'scopeHash' | 'checkpoint' | 'hash'>,
  now: () => Date
): Promise<void> {
  const nowIso = now().toISOString();
  const updated = await tx.run(sql`
    UPDATE sync_engine_scope_meta SET
      last_checkpoint = ${input.checkpoint},
      last_hash = ${input.hash},
      last_active_at = ${nowIso},
      updated_at = ${nowIso},
      deleted_at = NULL
    WHERE id = ${input.scopeHash}
  `);
  if (updated.changes > 0) return;

  await tx.run(sql`
    INSERT INTO sync_engine_scope_meta (
      rowid, id, scope_hash, last_active_at, last_checkpoint, last_hash,
      created_at, updated_at, deleted_at
    )
    VALUES (
      (SELECT COALESCE(MAX(rowid), 0) + 1 FROM sync_engine_scope_meta),
      ${input.scopeHash},
      ${input.scopeHash},
      ${nowIso},
      ${input.checkpoint},
      ${input.hash},
      ${nowIso},
      ${nowIso},
      ${null}
    )
  `);
}

type PendingMutation = {
  readonly id: string;
  readonly name: string;
  readonly args: string;
  readonly created_at: string;
};

const WRITE_CAPTURE = deferredModule(
  () => import('@pkgs/sync-engine-shared-ts/wrap-mutation-db')
);

type RunnablePending = {
  readonly mutation: MutationRegistry[string];
  readonly value: unknown;
  readonly env: MutationEnv;
};

async function collectRunnablePending(
  pending: readonly PendingMutation[],
  deps: Pick<MergeApplierDeps, 'registry' | 'env'>
): Promise<readonly RunnablePending[]> {
  const registry = await resolveMutationRegistry(deps.registry);
  const runnable: RunnablePending[] = [];
  for (const row of pending) {
    const mutation = Object.hasOwn(registry, row.name)
      ? registry[row.name]
      : undefined;
    if (mutation === undefined) continue;
    let rawArgs: unknown;
    try {
      rawArgs = JSON.parse(row.args);
    } catch {
      continue;
    }
    const parsed = await parseStandardSchema(mutation.args, rawArgs);
    if (!parsed.ok) continue;
    runnable.push({
      mutation,
      value: parsed.value,
      env: { ...deps.env, now: () => new Date(row.created_at) },
    });
  }
  return runnable;
}

async function rebasePending(
  tx: SqlClient,
  deps: Pick<MergeApplierDeps, 'registry' | 'env' | 'clientId'>,
  changed: Set<string>,
  replay: 'all' | 'marked' = 'all'
): Promise<boolean> {
  const pending = await tx.query(sql<PendingMutation>`
    SELECT id, name, args, created_at
    FROM sync_engine_mutations
    WHERE client_id = ${deps.clientId}
      AND deleted_at IS NULL
    ${replay === 'marked' ? raw('AND cache_replay_required = 1') : raw('')}
    ORDER BY seq ASC
  `);
  activeSpan()?.setAttribute(ATTR.APP_SYNC_BATCH_SIZE, pending.length);
  if (pending.length === 0) return false;
  for (const row of pending) {
    assert.ok(row.id.length > 0, 'sync_engine_mutations id must be non-empty');
    assert.ok(
      row.name.length > 0,
      'sync_engine_mutations name must be non-empty'
    );
  }
  const runnable = await collectRunnablePending(pending, deps);
  if (runnable.length > 0) {
    const { wrapMutationDb } = await WRITE_CAPTURE.load();
    const writes: Array<(db: SqlTx) => Promise<void>> = runnable.map(
      ({ mutation, value, env }) =>
        async (db) => {
          const wrapped = wrapMutationDb(db, env);
          await mutation.run({ tx: wrapped.tx, env }, value);
          for (const table of wrapped.getCapture().tables) changed.add(table);
        }
    );
    await replayWithSavepoints(tx, writes);
  }
  if (replay === 'marked' && pending.length > 0) {
    await tx.run(sql`UPDATE sync_engine_mutations SET cache_replay_required = NULL
      WHERE client_id = ${deps.clientId} AND cache_replay_required = 1 AND deleted_at IS NULL`);
  }
  return pending.length > 0;
}

export async function reapplyPendingAfterWipe(
  deps: MergeApplierDeps,
  replay: 'all' | 'marked' = 'all'
): Promise<void> {
  await withMergeSingleFlight(deps.db, async () => {
    const changed = new Set<string>();
    await deps.db.transaction(async (tx) => {
      bindTxToDb(tx, deps.db);
      await observeSync('rebase', () =>
        rebasePending(tx, deps, changed, replay)
      );
    });
    if (changed.size > 0)
      observeSyncNow('notify', () => deps.bus.emit([...changed]));
  });
}

async function mergeInputTables(
  tx: SqlClient,
  deps: MergeApplierDeps,
  input: MergeFullInput,
  changed: Set<string>
): Promise<void> {
  for (const [table, rows] of Object.entries(input.tables)) {
    if (await mergeTable({ tx, table, rows, env: deps.env })) {
      changed.add(table);
    }
  }
  for (const table of await healOptimisticPeerOrphans(
    tx,
    input.tables,
    deps.env.now().toISOString()
  )) {
    changed.add(table);
  }
}

async function runMerge(
  deps: MergeApplierDeps,
  input: MergeFullInput
): Promise<'applied' | 'stale'> {
  activeSpan()?.setAttribute(
    ATTR.APP_SYNC_ROWS,
    Object.values(input.tables).reduce((sum, rows) => sum + rows.length, 0)
  );
  activeSpan()?.setAttribute(
    ATTR.APP_SYNC_TABLES,
    Object.keys(input.tables).length
  );
  let applied = false;
  const changed = new Set<string>();
  await deps.db.transaction(async (tx) => {
    bindTxToDb(tx, deps.db);
    if (input.isCurrent?.() === false) return;
    if (await isStale(tx, input.scopeHash, input.checkpoint)) return;
    if (input.isCurrent?.() === false) return;
    await mergeInputTables(tx, deps, input, changed);
    await touchScopeMeta(tx, input, deps.env.now);
    if (input.queryName !== undefined) {
      await upsertSnapshot(
        tx,
        entitySnapshotWrite({
          scope: input.scopeHash,
          queryName: input.queryName,
          checkpoint: input.checkpoint,
          hash: input.hash,
          validatedAt: deps.env.now().toISOString(),
        }),
        deps.env.now().toISOString()
      );
      changed.add('sync_engine_query_snapshots');
    }
    const rebased = await observeSync('rebase', () =>
      rebasePending(tx, deps, changed)
    );
    if (rebased) input.onRebasedPending?.();
    applied = true;
  });
  if (!applied) return 'stale';
  observeSyncNow('notify', () => deps.bus.emit([...changed]));
  return 'applied';
}

export async function applyFullMerge(
  deps: MergeApplierDeps,
  input: MergeFullInput
): Promise<'applied' | 'stale'> {
  return withMergeSingleFlight(deps.db, () => runMerge(deps, input));
}

function filterDeviceOwnedRows(
  deps: MergeApplierDeps,
  rows: readonly QueryRow[]
): readonly QueryRow[] {
  if (rows.length === 0) return rows;
  const sample = rows[0];
  if (sample === undefined || !('device_id' in sample)) return rows;
  return rows.filter((row) => {
    const owner = row['device_id'];
    return typeof owner !== 'string' || owner === deps.env.deviceId;
  });
}

export type RowImageCheckpointRaise = {
  readonly checkpoint: string;
  readonly scopes: readonly string[];
};

export async function applyRowImages(
  deps: MergeApplierDeps,
  tables: Readonly<Record<string, readonly QueryRow[]>>,
  opts?: {
    readonly raise?: RowImageCheckpointRaise;
  }
): Promise<void> {
  const filtered: Record<string, readonly QueryRow[]> = {};
  for (const [table, rows] of Object.entries(tables)) {
    if (!isValidTableName(table)) continue;
    filtered[table] = filterDeviceOwnedRows(deps, rows);
  }
  await withMergeSingleFlight(deps.db, async () => {
    const changed = new Set<string>();
    await deps.db.transaction(async (tx) => {
      bindTxToDb(tx, deps.db);
      for (const [table, rows] of Object.entries(filtered)) {
        if (rows.length === 0) continue;
        await observeSync(
          'validate',
          () => assertCompleteNewRowImages(tx, table, rows),
          { [ATTR.APP_SYNC_BATCH_SIZE]: rows.length }
        );
        const ok = await mergeTable({
          tx,
          table,
          rows,
          env: deps.env,
          skipInvalidIds: true,
        });
        if (ok) changed.add(table);
      }
      await clearOptimisticPeerRows(tx, filtered, deps.env.now().toISOString());
      await observeSync('rebase', () => rebasePending(tx, deps, changed));
      if (opts?.raise !== undefined) {
        await raiseScopeCheckpoints(
          tx,
          opts.raise.scopes,
          opts.raise.checkpoint,
          { now: () => deps.env.now().getTime() }
        );
      }
    });
    if (changed.size > 0)
      observeSyncNow('notify', () => deps.bus.emit([...changed]));
  });
}

export async function detachScope(
  deps: Pick<MergeApplierDeps, 'db' | 'bus' | 'env'>,
  scopeHash: string
): Promise<void> {
  const nowIso = deps.env.now().toISOString();
  await withMergeSingleFlight(deps.db, async () => {
    await deps.db.run(sql`
      UPDATE sync_engine_scope_meta
      SET deleted_at = ${nowIso}, updated_at = ${nowIso}
      WHERE scope_hash = ${scopeHash}
        AND deleted_at IS NULL
    `);
    observeSyncNow('notify', () => deps.bus.emit(['sync_engine_scope_meta']));
  });
}

type SnapshotDeps = Pick<MergeApplierDeps, 'db' | 'bus' | 'env'>;

export type ResultMergeInput = {
  readonly scopeHash: string;
  readonly queryName: string;
  readonly retention: string;
  readonly checkpoint: string;
  readonly hash: string;
  readonly result: ResultSnapshotWire;
  readonly isCurrent: () => boolean;
  readonly pinned: () => ReadonlySet<string>;
  readonly limits: RetentionLimits;
};

const SNAPSHOT_TABLES = [
  'sync_engine_query_snapshots',
  'sync_engine_scope_meta',
];

export async function applyResultSnapshot(
  deps: SnapshotDeps,
  input: ResultMergeInput
): Promise<'applied' | 'stale'> {
  let applied = false;
  await withMergeSingleFlight(deps.db, async () => {
    await deps.db.transaction(async (tx) => {
      bindTxToDb(tx, deps.db);
      if (!input.isCurrent()) return;
      if (await isStale(tx, input.scopeHash, input.checkpoint)) return;
      const stored = await readSnapshotRow(tx, input.scopeHash);
      if (
        stored?.checkpoint != null &&
        compareCheckpoint(input.checkpoint, stored.checkpoint) <= 0
      )
        return;
      const nowIso = deps.env.now().toISOString();
      const write = resultSnapshotWrite({
        scope: input.scopeHash,
        queryName: input.queryName,
        retention: input.retention,
        checkpoint: input.checkpoint,
        hash: input.hash,
        result: input.result,
        validatedAt: nowIso,
      });
      await upsertSnapshot(tx, write, nowIso);
      await touchScopeMeta(tx, input, deps.env.now);
      await evictRetainedResults(tx, input.pinned(), input.limits);
      applied = true;
    });
    if (applied) deps.bus.emit(SNAPSHOT_TABLES);
  });
  return applied ? 'applied' : 'stale';
}

export async function denyScope(
  deps: SnapshotDeps,
  args: {
    readonly scopeHash: string;
    readonly queryName: string;
    readonly kind: SnapshotKind;
  }
): Promise<void> {
  const nowIso = deps.env.now().toISOString();
  await withMergeSingleFlight(deps.db, async () => {
    await deps.db.transaction(async (tx) => {
      bindTxToDb(tx, deps.db);
      const existing = await readSnapshotRow(tx, args.scopeHash);
      if (existing?.state === 'denied') return;
      await upsertSnapshot(
        tx,
        deniedSnapshotWrite({
          scope: args.scopeHash,
          queryName: args.queryName,
          kind: args.kind,
        }),
        nowIso
      );
      await tx.run(sql`
        UPDATE sync_engine_scope_meta
        SET deleted_at = ${nowIso}, updated_at = ${nowIso}
        WHERE scope_hash = ${args.scopeHash} AND deleted_at IS NULL
      `);
    });
    deps.bus.emit(SNAPSHOT_TABLES);
  });
}
