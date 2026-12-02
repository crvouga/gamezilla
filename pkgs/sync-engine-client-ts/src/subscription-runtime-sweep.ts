import { present } from '@pkgs/assert-root-shared-ts/present';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import type { QueryRetryNotice } from '@pkgs/sync-engine-shared-ts/define-query';
import type {
  QueryContract,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';
import { parseStandardSchema } from '@pkgs/sync-engine-shared-ts/standard-schema';
import type {
  QueryRequestItem,
  QueryResponse,
} from '@pkgs/sync-engine-shared-ts/v2';
import { ensureEntitySnapshot } from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { ScopeActivityStore } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';
import { stampScopeConfirmed } from './last-synced';
import { computeLocalScopeHash } from './local-scope-hash';
import type { MergeApplierDeps } from './merge';
import { applyFullMerge, applyResultSnapshot, denyScope } from './merge';
import { postQueryBatch } from './post-query-batch';
import {
  loadScopeBasis,
  requestCacheKeys,
  resultRequestBasis,
} from './subscription-cache-keys';

const PERIOD_RETRY_MS = 1000;

export type SweepEntry = {
  readonly spec: {
    readonly name: string;
    readonly params: Readonly<Record<string, unknown>>;
    readonly version?: number;
    readonly period?: string;
    readonly settleOnNetworkError?: boolean;
  };
  readonly scope: string;
  firstSync: Promise<void>;
  resolveFirst: () => void;
  firstDone: boolean;
  refs: number;
  generation: number;
  stopped: boolean;
};

export type SubscriptionSweepContext = {
  readonly db: SqlClient;
  readonly postQueries: (
    requests: readonly QueryRequestItem[]
  ) => Promise<readonly QueryResponse[]>;
  readonly getMergeDeps: () => MergeApplierDeps;
  readonly queryRegistry?: QueryRegistry;
  readonly onError: (error: unknown) => void;
  readonly onSynced: () => void;
  readonly onQueryNotice?: (
    scope: string,
    notice: QueryRetryNotice | null
  ) => void;
  readonly onScopeSettled?: (scope: string) => void;
  readonly ensureBusWatch: () => void;
  readonly cleanScopes: Set<string>;
  readonly isRunning: () => boolean;
  readonly activity: ScopeActivityStore;
  readonly recordSources: (scope: string, sources: readonly string[]) => void;
  readonly pinnedScopes: () => ReadonlySet<string>;
  readonly retention: RetentionLimits;
};

export function markSweepFirst(entry: SweepEntry): void {
  if (entry.firstDone) return;
  entry.firstDone = true;
  entry.resolveFirst();
}

function isHttpNetworkError(error: unknown): boolean {
  return (
    error instanceof HttpNetworkError ||
    (error instanceof Error && error.name === 'HttpNetworkError')
  );
}

export function markFirstOnNetworkError(
  active: readonly SweepEntry[],
  gens: Map<string, number>,
  ctx: Pick<SubscriptionSweepContext, 'isRunning'>
): void {
  for (const entry of active) {
    if (entry.spec.settleOnNetworkError !== true) continue;
    if (gens.get(entry.scope) !== entry.generation) continue;
    if (!ctx.isRunning() || entry.stopped) continue;
    markSweepFirst(entry);
  }
}

function contractOf(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry
): QueryContract | undefined {
  return ctx.queryRegistry?.[entry.spec.name];
}

export async function buildSweepRequests(
  ctx: SubscriptionSweepContext,
  active: readonly SweepEntry[]
): Promise<QueryRequestItem[]> {
  ctx.ensureBusWatch();
  const requests: QueryRequestItem[] = [];
  for (const entry of active) {
    const cache = await requestCacheKeys({
      db: ctx.db,
      entry,
      queryRegistry: ctx.queryRegistry,
      getMergeDeps: ctx.getMergeDeps,
      scopeClean: ctx.cleanScopes.has(entry.scope),
    });
    const contract = contractOf(ctx, entry);
    if (contract !== undefined && isResultQuery(contract)) {
      const basis = await resultRequestBasis(ctx.db, entry.scope);
      if (basis.sources.length > 0)
        ctx.recordSources(entry.scope, basis.sources);
    }
    requests.push({
      name: entry.spec.name,
      supportsRetryableErrors: true,
      params: entry.spec.params,
      ...(entry.spec.version === undefined
        ? {}
        : { version: entry.spec.version }),
      ...(entry.spec.period === undefined ? {} : { period: entry.spec.period }),
      ...cache,
    });
  }
  return requests;
}

type Settlement = {
  readonly isCurrent: () => boolean;
};

async function settleDenied(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  settlement: Settlement
): Promise<boolean> {
  const contract = contractOf(ctx, entry);
  const kind =
    contract !== undefined && isResultQuery(contract) ? 'result' : 'entities';
  await denyScope(ctx.getMergeDeps(), {
    scopeHash: entry.scope,
    queryName: entry.spec.name,
    kind,
  });
  ctx.activity.succeeded(entry.scope);
  if (settlement.isCurrent()) {
    markSweepFirst(entry);
    ctx.onScopeSettled?.(entry.scope);
  }
  return false;
}

async function settleNotModified(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  settlement: Settlement
): Promise<boolean> {
  const healed = await healNotModifiedIfDrifted(ctx, entry, settlement);
  if (healed) return true;
  if (!settlement.isCurrent()) return false;
  const deps = ctx.getMergeDeps();
  const now = deps.env.now();
  await stampScopeConfirmed(ctx.db, entry.scope, now);
  const contract = contractOf(ctx, entry);
  if (contract !== undefined) {
    if (!isResultQuery(contract))
      await ensureEntitySnapshot(ctx.db, {
        scope: entry.scope,
        queryName: entry.spec.name,
        nowIso: now.toISOString(),
      });
    deps.bus.emit(['sync_engine_query_snapshots']);
  }
  if (!settlement.isCurrent()) return false;
  ctx.activity.succeeded(entry.scope);
  markSweepFirst(entry);
  ctx.onSynced();
  ctx.onScopeSettled?.(entry.scope);
  return true;
}

async function settleResultSnapshot(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  response: Extract<QueryResponse, { status: 'ok'; result: unknown }>,
  settlement: Settlement
): Promise<boolean> {
  const contract = ctx.queryRegistry?.[entry.spec.name];
  if (contract === undefined || !isResultQuery(contract)) {
    ctx.activity.fail(entry.scope, 'invalid');
    return false;
  }
  if ((entry.spec.period ?? null) !== response.result.period) {
    ctx.onQueryNotice?.(entry.scope, {
      code: 'period_mismatch',
      retryAfterMs: PERIOD_RETRY_MS,
    });
    return false;
  }
  const parsed = await parseStandardSchema(
    contract.result,
    response.result.value
  );
  const oversized =
    new TextEncoder().encode(canonicalJson(response.result.value)).byteLength >
    contract.maxBytes;
  if (!parsed.ok || oversized) {
    ctx.activity.fail(entry.scope, 'invalid');
    markSweepFirst(entry);
    return false;
  }
  if (!settlement.isCurrent()) return false;
  const outcome = await applyResultSnapshot(ctx.getMergeDeps(), {
    scopeHash: entry.scope,
    queryName: entry.spec.name,
    retention: contract.retention,
    checkpoint: response.checkpoint,
    hash: response.hash,
    result: response.result,
    isCurrent: settlement.isCurrent,
    pinned: ctx.pinnedScopes,
    limits: ctx.retention,
  });
  if (!settlement.isCurrent()) return false;
  if (outcome === 'applied') {
    ctx.recordSources(entry.scope, response.result.sources);
    ctx.activity.succeeded(entry.scope);
  }
  markSweepFirst(entry);
  ctx.onSynced();
  ctx.onScopeSettled?.(entry.scope);
  return outcome === 'applied';
}

async function settleEntitySnapshot(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  response: Extract<QueryResponse, { status: 'ok'; tables: unknown }>,
  settlement: Settlement
): Promise<boolean> {
  await applyFullMerge(ctx.getMergeDeps(), {
    scopeHash: entry.scope,
    queryName: entry.spec.name,
    checkpoint: response.checkpoint,
    hash: response.hash,
    tables: response.tables,
    isCurrent: settlement.isCurrent,
  });
  if (!settlement.isCurrent()) return false;
  ctx.activity.succeeded(entry.scope);
  markSweepFirst(entry);
  ctx.onSynced();
  ctx.onScopeSettled?.(entry.scope);
  return true;
}

async function handleSweepResponse(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  response: QueryResponse,
  capturedGen: number
): Promise<boolean> {
  const isCurrent = () =>
    capturedGen === entry.generation && ctx.isRunning() && !entry.stopped;
  if (!isCurrent()) return false;
  if (response.status === 'retry_later') {
    ctx.onQueryNotice?.(entry.scope, {
      code: response.code,
      retryAfterMs: response.retryAfterMs,
    });
    return false;
  }
  ctx.onQueryNotice?.(entry.scope, null);
  const settlement = { isCurrent };
  if (response.status === 'denied') return settleDenied(ctx, entry, settlement);
  if (response.status === 'unsupported') {
    ctx.activity.fail(entry.scope, 'incompatible');
    markSweepFirst(entry);
    return false;
  }
  if (response.status === 'not_modified')
    return settleNotModified(ctx, entry, settlement);
  if ('result' in response)
    return settleResultSnapshot(ctx, entry, response, settlement);
  return settleEntitySnapshot(ctx, entry, response, settlement);
}

async function healNotModifiedIfDrifted(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  settlement: Settlement
): Promise<boolean> {
  const contract = contractOf(ctx, entry);
  if (contract !== undefined && isResultQuery(contract)) {
    const basis = await resultRequestBasis(ctx.db, entry.scope);
    if (basis.lastHash !== undefined || !settlement.isCurrent()) return false;
    return refetchInFull(ctx, entry, settlement);
  }
  const basis = await loadScopeBasis(ctx.db, entry.scope);
  if (basis.last_hash === null) return false;
  if (contract === undefined) return false;
  const mergeDeps = ctx.getMergeDeps();
  const localHash = await computeLocalScopeHash({
    db: ctx.db,
    query: contract,
    params: entry.spec.params,
    env: mergeDeps.env,
  });
  if (localHash === basis.last_hash || !settlement.isCurrent()) return false;
  return refetchInFull(ctx, entry, settlement);
}

async function refetchInFull(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  settlement: Settlement
): Promise<boolean> {
  const [full] = await postQueryBatch(ctx.postQueries, [
    {
      name: entry.spec.name,
      params: entry.spec.params,
      ...(entry.spec.version === undefined
        ? {}
        : { version: entry.spec.version }),
      ...(entry.spec.period === undefined ? {} : { period: entry.spec.period }),
    },
  ]);
  if (full === undefined || full.status !== 'ok' || !settlement.isCurrent())
    return false;
  if ('result' in full)
    return settleResultSnapshot(ctx, entry, full, settlement);
  return settleEntitySnapshot(ctx, entry, full, settlement);
}

export async function applySweepResponses(args: {
  readonly ctx: SubscriptionSweepContext;
  readonly active: readonly SweepEntry[];
  readonly gens: Map<string, number>;
  readonly responses: readonly QueryResponse[];
}): Promise<void> {
  if (args.responses.length !== args.active.length) {
    throw new Error(
      `query batch length mismatch: ${args.responses.length} responses for ${args.active.length} requests`
    );
  }
  const newlyClean: string[] = [];
  for (let i = 0; i < args.active.length; i += 1) {
    const entry = present(args.active[i], 'args.active[i]');
    const response = args.responses[i];
    if (response === undefined) continue;
    if (args.gens.get(entry.scope) !== entry.generation) continue;
    if (!args.ctx.isRunning() || entry.stopped) continue;
    const clean = await handleSweepResponse(
      args.ctx,
      entry,
      response,
      args.gens.get(entry.scope) ?? -1
    );
    if (clean) newlyClean.push(entry.scope);
  }
  for (const scope of newlyClean) args.ctx.cleanScopes.add(scope);
}

export async function runSubscriptionSweep(
  ctx: SubscriptionSweepContext,
  active: readonly SweepEntry[]
): Promise<void> {
  if (active.length === 0) return;
  for (const entry of active) entry.generation += 1;
  const gens = new Map(active.map((e) => [e.scope, e.generation]));
  try {
    const requests = await buildSweepRequests(ctx, active);
    if (!ctx.isRunning()) return;
    const responses = await postQueryBatch(ctx.postQueries, requests);
    if (!ctx.isRunning()) return;
    await applySweepResponses({ ctx, active, gens, responses });
  } catch (error) {
    if (isHttpNetworkError(error)) {
      markFirstOnNetworkError(active, gens, ctx);
    }
    throw error;
  }
}
