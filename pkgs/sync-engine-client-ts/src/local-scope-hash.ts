import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { applyHardLimit } from '@pkgs/sync-engine-shared-ts/apply-hard-limit';
import { hashQueryTables } from '@pkgs/sync-engine-shared-ts/canonical';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  QueryCtx,
  QueryDef,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { DEFAULT_QUERY_LIMIT } from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  paramsSchemaOf,
  parseStandardSchema,
} from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

function rowSql(query: Sql<unknown>): Sql<QueryRow> {
  return new Sql<QueryRow>(query.strings, query.values);
}

export async function computeLocalScopeHash(args: {
  readonly db: SqlClient;
  readonly query: QueryDef<unknown>;
  readonly params: Readonly<Record<string, unknown>>;
  readonly env: MutationEnv;
}): Promise<string | null> {
  const parsedResult = await parseStandardSchema(
    paramsSchemaOf(args.query),
    args.params
  );
  if (!parsedResult.ok) return null;
  const parsed = parsedResult.value;

  const ctx: QueryCtx = {
    db: {
      query: (query) => args.db.query(rowSql(query)),
    },
    env: {
      actorId: args.env.actorId,
      deviceId: args.env.deviceId,
      accountId: args.env.accountId,
      isAnon: args.env.isAnon,
      now: args.env.now,
    },
  };

  let tables: Readonly<Record<string, readonly QueryRow[]>>;
  try {
    tables = await args.query.run(ctx, parsed);
  } catch {
    return null;
  }

  const limit = args.query.limit ?? DEFAULT_QUERY_LIMIT;
  const limited = applyHardLimit(tables, limit);
  return hashQueryTables(limited);
}
