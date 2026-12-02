import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { ResultQueryRunner } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import {
  canonicalJson,
  hashResultSnapshot,
} from '@pkgs/sync-engine-shared-ts/canonical';
import { RetryableQueryError } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  isComputedResult,
  type ResultPeriod,
} from '@pkgs/sync-engine-shared-ts/result-query';
import {
  paramsSchemaOf,
  parseStandardSchema,
} from '@pkgs/sync-engine-shared-ts/standard-schema';
import type {
  QueryResponse,
  QueryRow,
  ResultSnapshotWire,
} from '@pkgs/sync-engine-shared-ts/v2';
import { enforceResultSql } from './enforce-query-sql';

export class ResultQueryContractViolation extends Error {
  constructor(
    readonly queryName: string,
    detail: string
  ) {
    super(`ResultQueryContractViolation: query "${queryName}" ${detail}`);
    this.name = 'ResultQueryContractViolation';
  }
}

const PERIOD_RETRY_MS = 1000;

export type ResultQueryDeps = {
  readonly db: Pick<SqlClient, 'query'> &
    Partial<Pick<SqlClient, 'transaction' | 'run'>>;
  readonly auth: {
    readonly actorId: string;
    readonly deviceId: string;
    readonly accountId: string | null;
    readonly isAnon: boolean;
    readonly now: () => Date;
    readonly authenticatedAtMs?: number;
  };
  readonly nextCheckpoint: () => string;
};

export type ResultQueryInput = {
  readonly params: unknown;
  readonly lastHash?: string | undefined;
  readonly version?: number | undefined;
  readonly period?: string | undefined;
};

type SnapshotDb = ResultQueryDeps['db'];

function isPostgres(db: SnapshotDb): boolean {
  return 'dbScope' in db;
}

async function inSnapshot<T>(
  db: SnapshotDb,
  read: (tx: Pick<SnapshotDb, 'query'>) => Promise<T>
): Promise<T> {
  if (db.transaction === undefined) return read(db);
  return db.transaction(async (tx) => {
    if (isPostgres(db))
      await tx.run(
        raw('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
      );
    return read(tx);
  });
}

function runtimeEnv(deps: ResultQueryDeps): QueryCtx['env'] {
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

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

async function authorized(
  deps: ResultQueryDeps,
  runner: ResultQueryRunner<unknown, unknown>,
  params: unknown
): Promise<boolean> {
  if (runner.authorize === undefined)
    return runner.allowAnon === true || deps.auth.actorId.length > 0;
  const ctx: QueryCtx = {
    db: {
      query: (query: Sql<unknown>) => deps.db.query(sql<QueryRow>`${query}`),
    },
    env: runtimeEnv(deps),
  };
  try {
    return await runner.authorize(ctx, params);
  } catch {
    return false;
  }
}

async function readSnapshot(
  deps: ResultQueryDeps,
  runner: ResultQueryRunner<unknown, unknown>,
  params: unknown
) {
  const def = runner.contract;
  const sources = new Set<string>(def.sources);
  const output = await inSnapshot(deps.db, (tx) =>
    runner.run(
      {
        db: {
          query: async (query: Sql<unknown>) => {
            const enforced = enforceResultSql(query, def.name, def.sources);
            for (const table of enforced.sources) sources.add(table);
            return tx.query(enforced.query);
          },
        },
        env: runtimeEnv(deps),
      },
      params
    )
  );
  return { output, sources: [...sources].sort() };
}

async function boundedValue(
  runner: ResultQueryRunner<unknown, unknown>,
  value: unknown
): Promise<unknown> {
  const def = runner.contract;
  const parsed = await parseStandardSchema(def.result, value);
  if (!parsed.ok)
    throw new ResultQueryContractViolation(
      def.name,
      `returned a value its result schema rejects: ${parsed.issues.map((issue) => issue.message).join('; ')}`
    );
  const canonical = canonicalJson(parsed.value);
  const bytes = utf8Bytes(canonical);
  if (bytes > def.maxBytes)
    throw new ResultQueryContractViolation(
      def.name,
      `returned ${String(bytes)} bytes, over its ${String(def.maxBytes)} byte bound`
    );
  return JSON.parse(canonical) as unknown;
}

function assertClientPeriod(
  def: ResultQueryRunner<unknown, unknown>['contract'],
  period: ResultPeriod | null,
  clientPeriod: string | undefined
): void {
  if (period === null || clientPeriod === undefined) return;
  if (clientPeriod === period.key) return;
  throw new RetryableQueryError(
    'period_mismatch',
    PERIOD_RETRY_MS,
    `Query ${def.name}: client period ${clientPeriod} is not ${period.key}`
  );
}

function resultSnapshotResponse(args: {
  readonly checkpoint: string;
  readonly lastHash: string | undefined;
  readonly result: ResultSnapshotWire;
}): QueryResponse {
  const hash = hashResultSnapshot(args.result);
  if (args.lastHash !== undefined && args.lastHash === hash)
    return { status: 'not_modified' };
  return {
    status: 'ok',
    checkpoint: args.checkpoint,
    hash,
    result: args.result,
  };
}

function resultWire(args: {
  readonly value: unknown;
  readonly sources: readonly string[];
  readonly sourceAsOfMs: number | null;
  readonly period: ResultPeriod | null;
}): ResultSnapshotWire {
  return {
    value: args.value,
    sources: args.sources,
    sourceAsOf:
      args.sourceAsOfMs === null
        ? null
        : new Date(args.sourceAsOfMs).toISOString(),
    period: args.period?.key ?? null,
  };
}

export async function runResultQuery(
  deps: ResultQueryDeps,
  runner: ResultQueryRunner<unknown, unknown>,
  input: ResultQueryInput
): Promise<QueryResponse> {
  const def = runner.contract;
  const parsedParams = await parseStandardSchema(
    paramsSchemaOf(def),
    input.params
  );
  if (!parsedParams.ok) return { status: 'denied' };
  if (input.version !== undefined && input.version !== def.version)
    return { status: 'unsupported', supportedVersion: def.version };
  const period = def.period?.(deps.auth.now().getTime()) ?? null;
  assertClientPeriod(def, period, input.period);
  if (!(await authorized(deps, runner, parsedParams.value)))
    return { status: 'denied' };
  const checkpoint = deps.nextCheckpoint();
  const { output, sources } = await readSnapshot(
    deps,
    runner,
    parsedParams.value
  );
  const computed = isComputedResult(output);
  const value = await boundedValue(runner, computed ? output.value : output);
  assert.ok(
    sources.length > 0,
    `Result query ${def.name} read no source tables`
  );
  return resultSnapshotResponse({
    checkpoint,
    lastHash: input.lastHash,
    result: resultWire({
      value,
      sources,
      sourceAsOfMs: computed ? output.sourceAsOfMs : null,
      period,
    }),
  });
}
