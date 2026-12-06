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
import {
  ensureEntitySnapshot,
  presentEntitySnapshotScopes,
} from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { ScopeActivityStore } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';
import { stampScopesConfirmed } from './last-synced';
import type { MergeApplierDeps } from './merge';
import { applyFullMerge, applyResultSnapshot, denyScope } from './merge';
import { isOptimisticPeerCacheKnownEmpty } from './optimistic-peer-rows';
import { postQueryBatch } from './post-query-batch';
import { isScopeDrifted, requestCacheKeys } from './subscription-cache-keys';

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
  readonly dataVersion?: () => number;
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
      recordSources: ctx.recordSources,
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

type CleanCandidate = {
  readonly scope: string;
  readonly version: number;
};

function canKeepClean(
  ctx: SubscriptionSweepContext,
  startDataVersion: number | undefined
): boolean {
  return (
    (startDataVersion === undefined ||
      (ctx.dataVersion?.() ?? 0) === startDataVersion) &&
    isOptimisticPeerCacheKnownEmpty(ctx.db)
  );
}

function isStayedClean(
  args: Parameters<typeof applySweepResponses>[0],
  entry: SweepEntry
): boolean {
  return (
    canKeepClean(args.ctx, args.startDataVersion) &&
    (args.cleanBeforeSweep?.has(entry.scope) ?? false) &&
    args.ctx.cleanScopes.has(entry.scope)
  );
}

async function ensureMissingEntitySnapshots(
  ctx: SubscriptionSweepContext,
  active: readonly DeferredNotModified[],
  nowIso: string
): Promise<void> {
  const entityItems = active.filter(
    (item) => item.contract !== undefined && !isResultQuery(item.contract)
  );
  if (entityItems.length === 0) return;
  const present = await presentEntitySnapshotScopes(
    ctx.db,
    entityItems.map((item) => item.entry.scope)
  );
  for (const item of entityItems) {
    if (present.has(item.entry.scope)) continue;
    await ensureEntitySnapshot(ctx.db, {
      scope: item.entry.scope,
      queryName: item.entry.spec.name,
      nowIso,
    });
  }
}

async function flushConfirmedNotModified(
  ctx: SubscriptionSweepContext,
  deferred: readonly DeferredNotModified[],
  newlyClean: CleanCandidate[],
  startDataVersion?: number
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
  await ensureMissingEntitySnapshots(ctx, active, now.toISOString());
  if (active.some((item) => item.contract !== undefined))
    deps.bus.emit(['sync_engine_query_snapshots']);
  const keepClean = canKeepClean(ctx, startDataVersion);
  const version = ctx.dataVersion?.() ?? 0;
  for (const item of active) {
    if (!item.settlement.isCurrent()) continue;
    ctx.activity.succeeded(item.entry.scope);
    markSweepFirst(item.entry);
    ctx.onSynced();
    ctx.onScopeSettled?.(item.entry.scope);
    if (keepClean) newlyClean.push({ scope: item.entry.scope, version });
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
  newlyClean.push({ scope, version: ctx.dataVersion?.() ?? 0 });
}

function commitCleanScopes(
  ctx: SubscriptionSweepContext,
  candidates: readonly CleanCandidate[]
): void {
  const finalVersion = ctx.dataVersion?.() ?? 0;
  for (const candidate of candidates) {
    if (candidate.version === finalVersion)
      ctx.cleanScopes.add(candidate.scope);
  }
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
  await flushConfirmedNotModified(
    args.ctx,
    deferred,
    newlyClean,
    args.startDataVersion
  );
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
    const cleanBeforeSweep = new Set(
      active
        .filter((entry) => ctx.cleanScopes.has(entry.scope))
        .map((entry) => entry.scope)
    );
    const requests = await buildSweepRequests(ctx, active);
    if (!ctx.isRunning()) return;
    const responses = await postQueryBatch(ctx.postQueries, requests);
    if (!ctx.isRunning()) return;
    await applySweepResponses({
      ctx,
      active,
      gens,
      responses,
      cleanBeforeSweep,
      startDataVersion,
    });
  } catch (error) {
    if (isHttpNetworkError(error)) {
      markFirstOnNetworkError(active, gens, ctx);
    }
    throw error;
  }
}
