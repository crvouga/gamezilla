import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { withScopedRequestCache } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { RetryableQueryError } from '@pkgs/sync-engine-shared-ts/define-query';
import {
  isResultQuery,
  type QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';

import type { AuthErrorBody } from '@pkgs/sync-engine-shared-ts/v2';
import { MAX_QUERY_BODY_BYTES } from '@pkgs/sync-engine-shared-ts/v2';
import type { Hono } from 'hono';
import { isAuthErrorBody } from './auth-error';
import { syncBodyCap } from './body-cap';
import type { QueryBatchItem } from './parse-batch-body';
import { parseQueryBatchBody } from './parse-batch-body';
import type { SyncSqlVariables } from './resolve-request-sql';
import { resolveRequestSql } from './resolve-request-sql';
import {
  type QueryTruncation,
  runQuery,
  type SharedQueryCache,
} from './run-query';
import type { ComposedQueryEnv } from './run-result-query';
import type { SyncAppAuth } from './sync-app-auth';
import { assertSyncProtocol } from './sync-protocol-gate';

type RunQueryDeps = {
  readonly db: SqlClient;
  readonly registry: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly auth: SyncAppAuth & { readonly now: () => Date };
  readonly nextCheckpoint: () => string;
  readonly strictQueryLimits?: boolean;
  readonly onTruncated?: (clip: QueryTruncation) => void;
  readonly sharedQueryCache?: SharedQueryCache;
  readonly batchTopicSeqs?: Map<Topic, Promise<string | null>>;
};

async function runOne(deps: RunQueryDeps, body: QueryBatchItem) {
  try {
    return await runQuery(deps, {
      name: body.name,
      params: body.params,
      ...(body.lastHash !== undefined ? { lastHash: body.lastHash } : {}),
      ...(body.checkpoint !== undefined ? { checkpoint: body.checkpoint } : {}),
      ...(body.version !== undefined ? { version: body.version } : {}),
      ...(body.period !== undefined ? { period: body.period } : {}),
    });
  } catch (error) {
    if (
      !(error instanceof RetryableQueryError) ||
      body.supportsRetryableErrors !== true
    )
      throw error;
    return {
      status: 'retry_later' as const,
      code: error.code,
      retryAfterMs: error.retryAfterMs,
    };
  }
}

type IndexedItem = readonly [number, QueryBatchItem];

function isComposed(deps: RunQueryDeps, item: QueryBatchItem): boolean {
  return deps.runners?.[item.name]?.compose !== undefined;
}

function needsSnapshotTx(deps: RunQueryDeps, item: QueryBatchItem): boolean {
  const def = deps.registry[item.name];
  if (def === undefined || !isResultQuery(def)) return false;
  const runner = deps.runners?.[def.name];
  return runner?.compose === undefined && runner?.singleStatement !== true;
}

async function runParallel(
  deps: RunQueryDeps,
  entries: readonly IndexedItem[],
  responses: Awaited<ReturnType<typeof runOne>>[]
): Promise<void> {
  await Promise.all(
    entries.map(async ([index, item]) => {
      responses[index] = await runOne(deps, item);
    })
  );
}

async function runBatch(
  deps: RunQueryDeps,
  items: readonly QueryBatchItem[]
): Promise<Awaited<ReturnType<typeof runOne>>[]> {
  const responses = new Array<Awaited<ReturnType<typeof runOne>>>(items.length);
  const parallel: IndexedItem[] = [];
  const transactional: IndexedItem[] = [];
  const composed: IndexedItem[] = [];
  for (const [index, item] of items.entries()) {
    if (isComposed(deps, item)) composed.push([index, item]);
    else if (needsSnapshotTx(deps, item)) transactional.push([index, item]);
    else parallel.push([index, item]);
  }
  if (transactional.length === 0) {
    await runParallel(deps, [...parallel, ...composed], responses);
    return responses;
  }
  await runParallel(deps, parallel, responses);
  for (const [index, item] of transactional) {
    responses[index] = await runOne(deps, item);
  }
  await runParallel(deps, composed, responses);
  return responses;
}

export type MountQueryRoutesDeps = {
  readonly resolveAuth: (
    request: Request
  ) => Promise<SyncAppAuth | AuthErrorBody>;
  readonly getSql: () => SqlClient;
  readonly queries: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly nextCheckpoint: () => string;
  readonly now: () => number;
  readonly strictQueryLimits?: boolean;
  readonly onQueryTruncated?: (clip: QueryTruncation) => void;
  readonly sharedQueryCache?: SharedQueryCache;
};

export function mountQueryRoutes(
  app: Hono<{ Variables: SyncSqlVariables }>,
  deps: MountQueryRoutesDeps
): void {
  const now = (): Date => new Date(deps.now());
  app.post('/query', syncBodyCap(MAX_QUERY_BODY_BYTES), async (c) => {
    const db = withScopedRequestCache(resolveRequestSql(c, deps.getSql));
    const protocolErr = assertSyncProtocol(c.req.raw);
    if (protocolErr !== null) return c.json(protocolErr, 401);
    const auth = await deps.resolveAuth(c.req.raw);
    if (isAuthErrorBody(auth)) {
      return c.json(auth, 401);
    }
    const parsed = parseQueryBatchBody(await c.req.json());
    if (parsed === null) {
      return c.json({ status: 'denied' as const }, 400);
    }
    const runDeps: RunQueryDeps = {
      db,
      registry: deps.queries,
      ...(deps.runners === undefined ? {} : { runners: deps.runners }),
      ...(deps.composed === undefined ? {} : { composed: deps.composed }),
      auth: { ...auth, now },
      nextCheckpoint: deps.nextCheckpoint,
      ...(deps.strictQueryLimits === true ? { strictQueryLimits: true } : {}),
      ...(deps.onQueryTruncated === undefined
        ? {}
        : { onTruncated: deps.onQueryTruncated }),
      ...(deps.sharedQueryCache === undefined
        ? {}
        : {
            sharedQueryCache: deps.sharedQueryCache,
            batchTopicSeqs: new Map<Topic, Promise<string | null>>(),
          }),
    };
    const responses = await runBatch(runDeps, parsed.queries);
    assert.equals(
      responses.length,
      parsed.queries.length,
      'query batch response count'
    );
    return c.json({ responses }, 200);
  });
}
