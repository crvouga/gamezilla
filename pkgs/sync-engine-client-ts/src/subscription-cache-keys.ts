import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

import type {
  QueryContract,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  parseStoredSources,
  readSnapshotRow,
  storedResultIsIntact,
} from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';
import { computeLocalScopeHash } from './local-scope-hash';
import type { MergeApplierDeps } from './merge';

export type ScopeCacheEntry = {
  readonly scope: string;
  readonly spec: {
    readonly name: string;
    readonly params: Readonly<Record<string, unknown>>;
  };
};

export async function loadScopeBasis(
  db: SqlClient,
  scope: string
): Promise<{ last_checkpoint: string | null; last_hash: string | null }> {
  const rows = await db.query(sql<{
    last_checkpoint: string | null;
    last_hash: string | null;
  }>`
    SELECT last_checkpoint, last_hash
    FROM sync_engine_scope_meta
    WHERE scope_hash = ${scope}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const meta = rows[0];
  return {
    last_checkpoint: meta?.last_checkpoint ?? null,
    last_hash: meta?.last_hash ?? null,
  };
}

export type ResultRequestBasis = {
  readonly lastHash?: string;
  readonly checkpoint?: string;
  readonly sources: readonly string[];
};

export async function resultRequestBasis(
  db: SqlClient,
  scope: string
): Promise<ResultRequestBasis> {
  const row = await readSnapshotRow(db, scope);
  if (row === null || row.kind !== 'result' || !storedResultIsIntact(row))
    return { sources: [] };
  return {
    sources: parseStoredSources(row.sources),
    ...(row.hash === null ? {} : { lastHash: row.hash }),
    ...(row.checkpoint === null ? {} : { checkpoint: row.checkpoint }),
  };
}

async function scopeHashStillHolds(args: {
  readonly db: SqlClient;
  readonly entry: ScopeCacheEntry;
  readonly declared: QueryContract | undefined;
  readonly getMergeDeps: () => MergeApplierDeps;
  readonly scopeClean: boolean;
  readonly lastHash: string;
}): Promise<boolean> {
  if (args.scopeClean) return true;
  const query = args.declared;
  if (query === undefined || isResultQuery(query)) return true;
  const localHash = await computeLocalScopeHash({
    db: args.db,
    query,
    params: args.entry.spec.params,
    env: args.getMergeDeps().env,
  });
  return localHash === args.lastHash;
}

export async function requestCacheKeys(args: {
  readonly db: SqlClient;
  readonly entry: ScopeCacheEntry;
  readonly queryRegistry: QueryRegistry | undefined;
  readonly getMergeDeps: () => MergeApplierDeps;
  readonly scopeClean: boolean;
  readonly recordSources?: (scope: string, sources: readonly string[]) => void;
}): Promise<{ readonly lastHash?: string; readonly checkpoint?: string }> {
  const declared = args.queryRegistry?.[args.entry.spec.name];
  if (declared !== undefined && isResultQuery(declared)) {
    const basis = await resultRequestBasis(args.db, args.entry.scope);
    if (basis.sources.length > 0)
      args.recordSources?.(args.entry.scope, basis.sources);
    return {
      ...(basis.lastHash === undefined ? {} : { lastHash: basis.lastHash }),
      ...(basis.checkpoint === undefined
        ? {}
        : { checkpoint: basis.checkpoint }),
    };
  }
  const basis = await loadScopeBasis(args.db, args.entry.scope);
  const checkpoint =
    basis.last_checkpoint !== null ? { checkpoint: basis.last_checkpoint } : {};
  if (basis.last_hash === null) return checkpoint;
  const holds = await scopeHashStillHolds({
    db: args.db,
    entry: args.entry,
    declared,
    getMergeDeps: args.getMergeDeps,
    scopeClean: args.scopeClean,
    lastHash: basis.last_hash,
  });
  return holds ? { lastHash: basis.last_hash, ...checkpoint } : checkpoint;
}

export async function isScopeDrifted(args: {
  readonly db: SqlClient;
  readonly entry: ScopeCacheEntry;
  readonly contract: QueryContract | undefined;
  readonly getMergeDeps: () => MergeApplierDeps;
}): Promise<boolean> {
  if (args.contract !== undefined && isResultQuery(args.contract)) {
    const basis = await resultRequestBasis(args.db, args.entry.scope);
    return basis.lastHash === undefined;
  }
  const basis = await loadScopeBasis(args.db, args.entry.scope);
  if (basis.last_hash === null || args.contract === undefined) return false;
  const localHash = await computeLocalScopeHash({
    db: args.db,
    query: args.contract,
    params: args.entry.spec.params,
    env: args.getMergeDeps().env,
  });
  return localHash !== basis.last_hash;
}
