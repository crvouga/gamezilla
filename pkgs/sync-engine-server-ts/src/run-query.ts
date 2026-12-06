import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { propagateRequestMeta } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { applyHardLimit } from '@pkgs/sync-engine-shared-ts/apply-hard-limit';
import { hashQueryTables } from '@pkgs/sync-engine-shared-ts/canonical';
import type {
  QueryCtx,
  QueryDef,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  DEFAULT_QUERY_LIMIT,
  isResultQuery,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { parseStandardSchema } from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import { enforceEntitySql, toRowQuery } from './enforce-query-sql';
import type { ComposedQueryEnv } from './run-result-query';
import { runResultQuery } from './run-result-query';

export type RunQueryInput = {
  readonly name: string;
  readonly params: unknown;
  readonly lastHash?: string | undefined;
  readonly checkpoint?: string | undefined;
  readonly version?: number | undefined;
  readonly period?: string | undefined;
};

export type RunQueryAuth = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
  readonly now: () => Date;
  readonly authenticatedAtMs?: number;
};

export type RunQueryDeps = {
  readonly db: Pick<SqlClient, 'query'> &
    Partial<Pick<SqlClient, 'transaction' | 'run'>>;
  readonly registry: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly auth: RunQueryAuth;
  readonly nextCheckpoint: () => string;
  readonly strictQueryLimits?: boolean;
  readonly onTruncated?: (clip: QueryTruncation) => void;
};

export type QueryTruncation = {
  readonly queryName: string;
  readonly limit: number;
};

export class QueryLimitExceeded extends Error {
  readonly queryName: string;
  readonly limit: number;

  constructor(queryName: string, limit: number) {
    super(
      `QueryLimitExceeded: query "${queryName}" exceeded hard limit ${String(limit)}`
    );
    this.name = 'QueryLimitExceeded';
    this.queryName = queryName;
    this.limit = limit;
  }
}

type QueryTables = Awaited<ReturnType<QueryDef<unknown>['run']>>;

export async function runQuery(
  deps: RunQueryDeps,
  input: RunQueryInput
): Promise<QueryResponse> {
  const def = deps.registry[input.name];
  if (def === undefined) {
    return { status: 'denied' };
  }
  if (isResultQuery(def)) {
    const runner = deps.runners?.[def.name];
    assert.defined(runner, `Result query ${def.name}: no server runner`);
    return runResultQuery(deps, runner, input);
  }
  return runDefinedQuery(deps, def, input);
}

function authEnv(auth: RunQueryAuth): QueryCtx['env'] {
  return {
    actorId: auth.actorId,
    deviceId: auth.deviceId,
    accountId: auth.accountId,
    isAnon: auth.isAnon,
    now: auth.now,
    ...(auth.authenticatedAtMs === undefined
      ? {}
      : { authenticatedAtMs: auth.authenticatedAtMs }),
  };
}

function enforcedCtx(
  deps: RunQueryDeps,
  env: QueryCtx['env'],
  limit: number
): QueryCtx {
  return {
    db: {
      query: async (query: Sql<unknown>) =>
        deps.db.query(enforceEntitySql(query, limit)),
    },
    env,
  };
}

async function isAuthorized(
  deps: RunQueryDeps,
  def: QueryDef<unknown>,
  env: QueryCtx['env'],
  params: unknown
): Promise<boolean> {
  if (def.authorize === undefined) {
    return def.allowAnon === true || deps.auth.actorId.length > 0;
  }
  const ctx: QueryCtx = {
    db: propagateRequestMeta(deps.db, {
      query: (query: Sql<unknown>) => deps.db.query(toRowQuery(query)),
    }),
    env,
  };
  try {
    return await def.authorize(ctx, params);
  } catch {
    return false;
  }
}

function enforceQueryLimit(
  deps: RunQueryDeps,
  def: QueryDef<unknown>,
  tables: QueryTables,
  limit: number
): void {
  let total = 0;
  for (const rows of Object.values(tables)) {
    total += rows.length;
  }
  if (total <= limit) return;
  if (deps.strictQueryLimits === true && def.limitIsDefault === true) {
    throw new QueryLimitExceeded(def.name, limit);
  }
  deps.onTruncated?.({ queryName: def.name, limit });
}

async function runDefinedQuery(
  deps: RunQueryDeps,
  def: QueryDef<unknown>,
  input: RunQueryInput
): Promise<QueryResponse> {
  const paramsSchema = def.params;
  assert.defined(paramsSchema, `Query ${def.name}: params schema missing`);
  const parsedParams = await parseStandardSchema(paramsSchema, input.params);
  if (!parsedParams.ok) {
    return { status: 'denied' };
  }
  const params = parsedParams.value;
  const limit = def.limit ?? DEFAULT_QUERY_LIMIT;
  const env = authEnv(deps.auth);
  if (!(await isAuthorized(deps, def, env, params))) {
    return { status: 'denied' };
  }

  const checkpoint = deps.nextCheckpoint();
  const tables = await def.run(enforcedCtx(deps, env, limit), params);
  enforceQueryLimit(deps, def, tables, limit);
  const limited = applyHardLimit(tables, limit);
  const hash = hashQueryTables(limited);

  if (input.lastHash !== undefined && input.lastHash === hash) {
    return { status: 'not_modified' };
  }

  return {
    status: 'ok',
    checkpoint,
    hash,
    tables: limited,
  };
}
