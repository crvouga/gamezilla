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
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { ScopeActivityStore } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';
import { stampScopesConfirmed } from './last-synced';
import type { MergeApplierDeps } from './merge';
import { applyFullMerge, applyResultSnapshot, denyScope } from './merge';
import { isOptimisticPeerCacheKnownEmpty } from './optimistic-peer-rows';
import { postQueryBatch } from './post-query-batch';
import {
  ensureMissingEntitySnapshots,
  isScopeDrifted,
  requestCacheKeys,
} from './subscription-cache-keys';
import {
  type CleanCandidate,
  commitCleanScopes,
  currentScopeVersion,
  type PendingEntry,
} from './subscription-pending';

const PERIOD_RETRY_MS = 1000;

export type SweepEntry = PendingEntry;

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
  readonly dataVersion?: () => number;
  readonly scopeVersion?: (scope: string) => number;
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

function baseQueryItem(spec: SweepEntry['spec']): QueryRequestItem {
  return {
    name: spec.name,
    params: spec.params,
    ...(spec.version === undefined ? {} : { version: spec.version }),
    ...(spec.period === undefined ? {} : { period: spec.period }),
  };
}

export async function buildSweepRequests(
  ctx: SubscriptionSweepContext,
  active: readonly SweepEntry[],
  verifiedCleanScopes?: Set<string>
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
      recordSources: ctx.recordSources,
      ...(verifiedCleanScopes === undefined
        ? {}
        : { onHashVerified: (scope) => verifiedCleanScopes.add(scope) }),
    });
    requests.push({
      ...baseQueryItem(entry.spec),
      supportsRetryableErrors: true,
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

type DeferredNotModified = {
  readonly entry: SweepEntry;
  readonly settlement: Settlement;
  readonly contract: QueryContract | undefined;
};

function canKeepScopeClean(
  ctx: SubscriptionSweepContext,
  scope: string,
  startScopeVersions: ReadonlyMap<string, number> | undefined,
  startDataVersion: number | undefined
): boolean {
  const start = startScopeVersions?.get(scope) ?? startDataVersion;
  return (
    (start === undefined || currentScopeVersion(ctx, scope) === start) &&
    isOptimisticPeerCacheKnownEmpty(ctx.db)
  );
}

function isStayedClean(
  args: Parameters<typeof applySweepResponses>[0],
  entry: SweepEntry
): boolean {
  const clean =
    ((args.cleanBeforeSweep?.has(entry.scope) ?? false) &&
      args.ctx.cleanScopes.has(entry.scope)) ||
    (args.verifiedCleanScopes?.has(entry.scope) ?? false);
  return (
    clean &&
    canKeepScopeClean(
      args.ctx,
      entry.scope,
      args.startScopeVersions,
      args.startDataVersion
    )
  );
}

async function flushConfirmedNotModified(
  ctx: SubscriptionSweepContext,
  deferred: readonly DeferredNotModified[],
  newlyClean: CleanCandidate[],
  startVersions: {
    readonly startScopeVersions?: ReadonlyMap<string, number> | undefined;
    readonly startDataVersion?: number | undefined;
  }
): Promise<void> {
  const active = deferred.filter((item) => item.settlement.isCurrent());
  if (active.length === 0) return;
  const deps = ctx.getMergeDeps();
  const now = deps.env.now();
  await stampScopesConfirmed(
    ctx.db,
    active.map((item) => item.entry.scope),
    now
  );
  await ensureMissingEntitySnapshots(ctx.db, active, now.toISOString());
  if (active.some((item) => item.contract !== undefined))
    deps.bus.emit(['sync_engine_query_snapshots']);
  for (const item of active) {
    if (!item.settlement.isCurrent()) continue;
    ctx.activity.succeeded(item.entry.scope);
    markSweepFirst(item.entry);
    ctx.onSynced();
    ctx.onScopeSettled?.(item.entry.scope);
    if (
      canKeepScopeClean(
        ctx,
        item.entry.scope,
        startVersions.startScopeVersions,
        startVersions.startDataVersion
      )
    ) {
      newlyClean.push({
        scope: item.entry.scope,
        version: currentScopeVersion(ctx, item.entry.scope),
      });
    }
  }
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
  let rebasedPending = false;
  const outcome = await applyFullMerge(ctx.getMergeDeps(), {
    scopeHash: entry.scope,
    queryName: entry.spec.name,
    checkpoint: response.checkpoint,
    hash: response.hash,
    tables: response.tables,
    isCurrent: settlement.isCurrent,
    onRebasedPending: () => {
      rebasedPending = true;
    },
  });
  if (!settlement.isCurrent()) return false;
  ctx.activity.succeeded(entry.scope);
  markSweepFirst(entry);
  ctx.onSynced();
  ctx.onScopeSettled?.(entry.scope);
  return (
    outcome === 'applied' &&
    !rebasedPending &&
    isOptimisticPeerCacheKnownEmpty(ctx.db)
  );
}

async function handleNonNotModifiedResponse(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  response: Exclude<QueryResponse, { status: 'not_modified' }>,
  settlement: Settlement
): Promise<boolean> {
  if (response.status === 'retry_later') {
    ctx.onQueryNotice?.(entry.scope, {
      code: response.code,
      retryAfterMs: response.retryAfterMs,
    });
    return false;
  }
  ctx.onQueryNotice?.(entry.scope, null);
  if (response.status === 'denied') return settleDenied(ctx, entry, settlement);
  if (response.status === 'unsupported') {
    ctx.activity.fail(entry.scope, 'incompatible');
    markSweepFirst(entry);
    return false;
  }
  if ('result' in response)
    return settleResultSnapshot(ctx, entry, response, settlement);
  return settleEntitySnapshot(ctx, entry, response, settlement);
}

type HealOutcome = 'none' | 'clean' | 'dirty';

async function healNotModifiedIfDrifted(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  settlement: Settlement,
  stayedClean: boolean
): Promise<HealOutcome> {
  if (stayedClean || !settlement.isCurrent()) return 'none';
  const drifted = await isScopeDrifted({
    db: ctx.db,
    entry,
    contract: contractOf(ctx, entry),
    getMergeDeps: ctx.getMergeDeps,
  });
  if (!drifted || !settlement.isCurrent()) return 'none';
  return refetchInFull(ctx, entry, settlement);
}

async function refetchInFull(
  ctx: SubscriptionSweepContext,
  entry: SweepEntry,
  settlement: Settlement
): Promise<HealOutcome> {
  const [full] = await postQueryBatch(ctx.postQueries, [
    baseQueryItem(entry.spec),
  ]);
  if (full === undefined || full.status !== 'ok' || !settlement.isCurrent())
    return 'none';
  const clean =
    'result' in full
      ? await settleResultSnapshot(ctx, entry, full, settlement)
      : await settleEntitySnapshot(ctx, entry, full, settlement);
  return clean ? 'clean' : 'dirty';
}

function recordClean(
  ctx: SubscriptionSweepContext,
  newlyClean: CleanCandidate[],
  scope: string
): void {
  newlyClean.push({ scope, version: currentScopeVersion(ctx, scope) });
}

async function applyEntryResponse(input: {
  readonly args: Parameters<typeof applySweepResponses>[0];
  readonly entry: SweepEntry;
  readonly response: QueryResponse;
  readonly deferred: DeferredNotModified[];
  readonly newlyClean: CleanCandidate[];
}): Promise<void> {
  const { args, entry, response, deferred, newlyClean } = input;
  const capturedGen = args.gens.get(entry.scope);
  if (capturedGen !== entry.generation) return;
  if (!args.ctx.isRunning() || entry.stopped) return;
  const settlement: Settlement = {
    isCurrent: () =>
      capturedGen === entry.generation &&
      args.ctx.isRunning() &&
      !entry.stopped,
  };
  if (response.status === 'not_modified') {
    await collectNotModified({ args, entry, settlement, deferred, newlyClean });
    return;
  }
  if (await handleNonNotModifiedResponse(args.ctx, entry, response, settlement))
    recordClean(args.ctx, newlyClean, entry.scope);
}

export async function applySweepResponses(args: {
  readonly ctx: SubscriptionSweepContext;
  readonly active: readonly SweepEntry[];
  readonly gens: Map<string, number>;
  readonly responses: readonly QueryResponse[];
  readonly cleanBeforeSweep?: ReadonlySet<string>;
  readonly verifiedCleanScopes?: ReadonlySet<string>;
  readonly startScopeVersions?: ReadonlyMap<string, number>;
  readonly startDataVersion?: number;
}): Promise<void> {
  if (args.responses.length !== args.active.length) {
    throw new Error(
      `query batch length mismatch: ${args.responses.length} responses for ${args.active.length} requests`
    );
  }
  const newlyClean: CleanCandidate[] = [];
  const deferred: DeferredNotModified[] = [];
  for (const [i, entry] of args.active.entries()) {
    const response = args.responses[i];
    if (response !== undefined)
      await applyEntryResponse({ args, entry, response, deferred, newlyClean });
  }
  await flushConfirmedNotModified(args.ctx, deferred, newlyClean, {
    startScopeVersions: args.startScopeVersions,
    startDataVersion: args.startDataVersion,
  });
  commitCleanScopes(args.ctx, newlyClean);
}

async function collectNotModified(input: {
  readonly args: Parameters<typeof applySweepResponses>[0];
  readonly entry: SweepEntry;
  readonly settlement: Settlement;
  readonly deferred: DeferredNotModified[];
  readonly newlyClean: CleanCandidate[];
}): Promise<void> {
  const { args, entry, settlement, deferred, newlyClean } = input;
  args.ctx.onQueryNotice?.(entry.scope, null);
  const healed = await healNotModifiedIfDrifted(
    args.ctx,
    entry,
    settlement,
    isStayedClean(args, entry)
  );
  if (healed !== 'none') {
    if (healed === 'clean') recordClean(args.ctx, newlyClean, entry.scope);
    return;
  }
  if (settlement.isCurrent()) {
    deferred.push({ entry, settlement, contract: contractOf(args.ctx, entry) });
  }
}

export async function runSubscriptionSweep(
  ctx: SubscriptionSweepContext,
  active: readonly SweepEntry[]
): Promise<void> {
  if (active.length === 0) return;
  for (const entry of active) entry.generation += 1;
  const gens = new Map(active.map((e) => [e.scope, e.generation]));
  try {
    const startDataVersion = ctx.dataVersion?.() ?? 0;
    const startScopeVersions = new Map(
      active.map((entry) => [
        entry.scope,
        currentScopeVersion(ctx, entry.scope),
      ])
    );
    const cleanBeforeSweep = new Set(
      active
        .filter((entry) => ctx.cleanScopes.has(entry.scope))
        .map((entry) => entry.scope)
    );
    const verifiedCleanScopes = new Set<string>();
    const requests = await buildSweepRequests(ctx, active, verifiedCleanScopes);
    if (!ctx.isRunning()) return;
    const responses = await postQueryBatch(ctx.postQueries, requests);
    if (!ctx.isRunning()) return;
    await applySweepResponses({
      ctx,
      active,
      gens,
      responses,
      cleanBeforeSweep,
      verifiedCleanScopes,
      startScopeVersions,
      startDataVersion,
    });
  } catch (error) {
    if (isHttpNetworkError(error)) {
      markFirstOnNetworkError(active, gens, ctx);
    }
    throw error;
  }
}
