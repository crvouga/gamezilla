import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { RetryableQueryError } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';

import type { AuthErrorBody } from '@pkgs/sync-engine-shared-ts/v2';
import { MAX_QUERY_BODY_BYTES } from '@pkgs/sync-engine-shared-ts/v2';
import type { Hono } from 'hono';
import { isAuthErrorBody } from './auth-error';
import { syncBodyCap } from './body-cap';
import type { QueryBatchItem } from './parse-batch-body';
import { parseQueryBatchBody } from './parse-batch-body';
import type { SyncSqlVariables } from './resolve-request-sql';
import { resolveRequestSql } from './resolve-request-sql';
import { type QueryTruncation, runQuery } from './run-query';
import type { SyncAppAuth } from './sync-app-auth';
import { assertSyncProtocol } from './sync-protocol-gate';

type RunQueryDeps = {
  readonly db: SqlClient;
  readonly registry: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly auth: SyncAppAuth & { readonly now: () => Date };
  readonly nextCheckpoint: () => string;
  readonly strictQueryLimits?: boolean;
  readonly onTruncated?: (clip: QueryTruncation) => void;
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

export type MountQueryRoutesDeps = {
  readonly resolveAuth: (
    request: Request
  ) => Promise<SyncAppAuth | AuthErrorBody>;
  readonly getSql: () => SqlClient;
  readonly queries: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly nextCheckpoint: () => string;
  readonly now: () => number;
  readonly strictQueryLimits?: boolean;
  readonly onQueryTruncated?: (clip: QueryTruncation) => void;
};

export function mountQueryRoutes(
  app: Hono<{ Variables: SyncSqlVariables }>,
  deps: MountQueryRoutesDeps
): void {
  const now = (): Date => new Date(deps.now());
  app.post('/query', syncBodyCap(MAX_QUERY_BODY_BYTES), async (c) => {
    const db = resolveRequestSql(c, deps.getSql);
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
      auth: { ...auth, now },
      nextCheckpoint: deps.nextCheckpoint,
      ...(deps.strictQueryLimits === true ? { strictQueryLimits: true } : {}),
      ...(deps.onQueryTruncated === undefined
        ? {}
        : { onTruncated: deps.onQueryTruncated }),
    };
    const responses = [];
    for (const item of parsed.queries) {
      responses.push(await runOne(runDeps, item));
    }
    assert.equals(
      responses.length,
      parsed.queries.length,
      'query batch response count'
    );
    return c.json({ responses }, 200);
  });
}
