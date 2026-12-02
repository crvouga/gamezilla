import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { applyHardLimit } from '@pkgs/sync-engine-shared-ts/apply-hard-limit';
import { hashQueryTables } from '@pkgs/sync-engine-shared-ts/canonical';
import type {
  QueryDef,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  DEFAULT_QUERY_LIMIT,
  isResultQuery,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  paramsSchemaOf,
  parseStandardSchema,
} from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { QueryResponse, QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import { enforceEntitySql } from './enforce-query-sql';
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

function queryEnv(deps: RunQueryDeps) {
  return {
    actorId: deps.auth.actorId,
    deviceId: deps.auth.deviceId,
    accountId: deps.auth.accountId,
    isAnon: deps.auth.isAnon,
    now: deps.auth.now,
    ...(deps.auth.authenticatedAtMs === undefined
      ? {}
      : { authenticatedAtMs: deps.auth.authenticatedAtMs }),
  };
}

async function authorizeDefinedQuery(
  deps: RunQueryDeps,
  def: QueryDef<unknown>,
  params: unknown,
  env: ReturnType<typeof queryEnv>
): Promise<boolean> {
  if (def.authorize === undefined)
    return def.allowAnon === true || deps.auth.actorId.length > 0;
  const authCtx = {
    db: {
      query: (query: Sql<unknown>) => deps.db.query(sql<QueryRow>`${query}`),
    },
    env,
  };
  try {
    return await def.authorize(authCtx, params);
  } catch {
    return false;
  }
}

function enforcedRunCtx(
  deps: RunQueryDeps,
  limit: number,
  env: ReturnType<typeof queryEnv>
) {
  return {
    db: {
      query: async (query: Sql<unknown>) => {
        const enforced = enforceEntitySql(query, limit);
        return deps.db.query(enforced);
      },
    },
    env,
  };
}

function reportOverflow(
  deps: RunQueryDeps,
  def: QueryDef<unknown>,
  tables: Readonly<Record<string, readonly unknown[]>>,
  limit: number
): void {
  const total = Object.values(tables).reduce(
    (sum, rows) => sum + rows.length,
    0
  );
  if (total <= limit) return;
  if (deps.strictQueryLimits === true && def.limitIsDefault === true)
    throw new QueryLimitExceeded(def.name, limit);
  deps.onTruncated?.({ queryName: def.name, limit });
}

async function runDefinedQuery(
  deps: RunQueryDeps,
  def: QueryDef<unknown>,
  input: RunQueryInput
): Promise<QueryResponse> {
  const parsedParams = await parseStandardSchema(
    paramsSchemaOf(def),
    input.params
  );
  if (!parsedParams.ok) return { status: 'denied' };
  const params = parsedParams.value;
  const limit = def.limit ?? DEFAULT_QUERY_LIMIT;
  const env = queryEnv(deps);
  if (!(await authorizeDefinedQuery(deps, def, params, env)))
    return { status: 'denied' };

  const checkpoint = deps.nextCheckpoint();
  const tables = await def.run(enforcedRunCtx(deps, limit, env), params);
  reportOverflow(deps, def, tables, limit);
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
