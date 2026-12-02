import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

import type {
  QueryDef,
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

type CacheKeys = { readonly lastHash?: string; readonly checkpoint?: string };

async function resultCacheKeys(
  db: SqlClient,
  scope: string
): Promise<CacheKeys> {
  const result = await resultRequestBasis(db, scope);
  return {
    ...(result.lastHash === undefined ? {} : { lastHash: result.lastHash }),
    ...(result.checkpoint === undefined
      ? {}
      : { checkpoint: result.checkpoint }),
  };
}

async function dirtyScopeCacheKeys(
  args: {
    readonly db: SqlClient;
    readonly entry: ScopeCacheEntry;
    readonly getMergeDeps: () => MergeApplierDeps;
  },
  query: QueryDef<unknown>,
  lastHash: string,
  checkpoint: CacheKeys
): Promise<CacheKeys> {
  const localHash = await computeLocalScopeHash({
    db: args.db,
    query,
    params: args.entry.spec.params,
    env: args.getMergeDeps().env,
  });
  if (localHash !== lastHash) return checkpoint;
  return { lastHash, ...checkpoint };
}

export async function requestCacheKeys(args: {
  readonly db: SqlClient;
  readonly entry: ScopeCacheEntry;
  readonly queryRegistry: QueryRegistry | undefined;
  readonly getMergeDeps: () => MergeApplierDeps;
  readonly scopeClean: boolean;
}): Promise<CacheKeys> {
  const declared = args.queryRegistry?.[args.entry.spec.name];
  if (declared !== undefined && isResultQuery(declared))
    return resultCacheKeys(args.db, args.entry.scope);
  const basis = await loadScopeBasis(args.db, args.entry.scope);
  const checkpoint =
    basis.last_checkpoint !== null ? { checkpoint: basis.last_checkpoint } : {};
  if (basis.last_hash === null) return checkpoint;
  if (args.scopeClean) return { lastHash: basis.last_hash, ...checkpoint };
  if (declared === undefined || isResultQuery(declared))
    return { lastHash: basis.last_hash, ...checkpoint };
  return dirtyScopeCacheKeys(args, declared, basis.last_hash, checkpoint);
}
