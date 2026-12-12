import { SqlClientImplPg } from '@pkgs/sql-client-postgres-shared-ts/impl-pg';
import { SqlClientImplPgClient } from '@pkgs/sql-client-postgres-shared-ts/impl-pg-client';
import type { PgExecutor } from '@pkgs/sql-client-postgres-shared-ts/impl-pg-shared';
import { pgRawQueryWithSearchPathPin } from '@pkgs/sql-client-postgres-shared-ts/impl-pg-shared';
import type {
  Client,
  Pool,
  PoolClient,
} from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import { sanitizePostgresUrlForNodePg } from '@pkgs/sql-client-postgres-shared-ts/sanitize-url-for-node-pg';
import {
  pinAndVerifyPgSessionSchema,
  postgresRejectsStartupSearchPathOption,
  setPgSessionSchema,
  withPostgresSearchPathOption,
} from '@pkgs/sql-client-postgres-shared-ts/session-schema';
import type { PostgresSqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { quotePgIdent } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { Client as PgClient, Pool as PgPool } from 'pg';
import { type ObservePgOpen, openSession } from './open-session';
import { createPgClientSession } from './pg-client-session';
import {
  completeQuery,
  connectPoolSync,
  type PinnedQuery,
  type QueryCallback,
} from './pool-adapter';
import { withReadLanes } from './read-lanes';

export type PgClientOptions = {
  readonly connectionTimeoutMillis?: number;
  readonly query_timeout?: number;
  readonly keepAlive?: boolean;
  readonly keepAliveInitialDelayMillis?: number;
  readonly application_name?: string;
  readonly pipeline?: boolean;
};

export function isLoopbackPostgresUrl(connectionString: string): boolean {
  try {
    const url = new URL(connectionString);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
      return false;
    }
    return (
      url.hostname === '127.0.0.1' ||
      url.hostname === 'localhost' ||
      url.hostname === '::1' ||
      url.hostname === '0.0.0.0'
    );
  } catch {
    return false;
  }
}

export type OpenPgClientArgs = {
  readonly connectionString: string;
  readonly dbScope: PostgresDbScope;
  readonly ensureSchema?: boolean;
  readonly skipDefaultPublicPin?: boolean;
  readonly clientOptions?: PgClientOptions;
  readonly observeOpen?: ObservePgOpen;
};

export type OpenPgClientResult = {
  readonly client: Client;
  readonly sqlClient: PostgresSqlClient;
};

export async function openPgClient(
  args: OpenPgClientArgs
): Promise<OpenPgClientResult> {
  const skipPin =
    args.skipDefaultPublicPin === true && args.dbScope.schema === 'public';
  const pinSearchPathEachQuery =
    !skipPin && postgresRejectsStartupSearchPathOption(args.connectionString);
  const pipeline =
    !pinSearchPathEachQuery && args.clientOptions?.pipeline === true;
  const client = createPgClientSession(
    new PgClient({
      connectionString: sanitizePostgresUrlForNodePg(args.connectionString),
      ...args.clientOptions,
      pipeline,
    })
  );
  await openSession({
    connect: () => client.connect(),
    close: () => client.end(),
    ...(args.observeOpen === undefined ? {} : { observe: args.observeOpen }),
    initialize: async () => {
      if (args.ensureSchema === true && args.dbScope.schema !== 'public') {
        await client.query(
          `CREATE SCHEMA IF NOT EXISTS ${quotePgIdent(args.dbScope.schema)}`
        );
      }
      if (!skipPin) {
        await pinAndVerifyPgSessionSchema(
          client,
          args.dbScope,
          args.connectionString
        );
      }
    },
  });
  return {
    client,
    sqlClient: new SqlClientImplPgClient(
      client,
      args.dbScope,
      pinSearchPathEachQuery
    ),
  };
}

export async function openPgClientWithReadLanes(
  args: OpenPgClientArgs & {
    readonly connections: number;
    readonly observePrimaryOpen?: (
      open: () => Promise<OpenPgClientResult>
    ) => Promise<OpenPgClientResult>;
  }
): Promise<OpenPgClientResult> {
  const open = () => openPgClient(args);
  const primary = await (args.observePrimaryOpen?.(open) ?? open());
  if (args.connections <= 1) return primary;
  return {
    client: primary.client,
    sqlClient: withReadLanes({
      primary: primary.sqlClient,
      openLane: async () => (await open()).sqlClient,
      connections: args.connections,
    }),
  };
}

export function adaptPgClientAsPool(
  client: Client,
  dbScope: PostgresDbScope,
  connectionString: string,
  options?: { readonly skipDefaultPublicPin?: boolean }
): Pool {
  const skipPin =
    options?.skipDefaultPublicPin === true && dbScope.schema === 'public';
  const pinSearchPathEachQuery =
    !skipPin && postgresRejectsStartupSearchPathOption(connectionString);
  const execQuery: PgExecutor['query'] = client.query.bind(client);
  const runPinnedQuery: PinnedQuery = (text, values) =>
    pgRawQueryWithSearchPathPin({
      queryable: { query: execQuery },
      execQuery,
      dbScope,
      pinSearchPathEachQuery,
      text,
      ...(values !== undefined && values.length > 0 ? { values } : {}),
    });
  const checkoutClient = (): PoolClient =>
    pinClientQueries(client, runPinnedQuery);
  let ended = false;
  const adapter = {
    connect: connectPoolSync(checkoutClient),
    query: (text: string, values?: unknown[], callback?: QueryCallback) =>
      completeQuery(runPinnedQuery(text, values), callback),
    end: async () => {
      if (ended) return;
      ended = true;
      await endPgClient(client);
    },
    on: () => adapter,
    totalCount: 1,
    idleCount: 0,
    waitingCount: 0,
  };
  return adapter;
}

function pinClientQueries(
  client: Client,
  runPinnedQuery: PinnedQuery
): PoolClient {
  return Object.assign(client, {
    query: (text: string, values?: unknown[]) => runPinnedQuery(text, values),
    release: () => undefined,
  });
}

async function endPgClient(client: Client): Promise<void> {
  try {
    await client.end();
  } catch (error: unknown) {
    throw new Error('Postgres pool failed to close its client', {
      cause: error,
    });
  }
}

export type CreatePgPoolArgs = {
  readonly connectionString: string;
  readonly dbScope: PostgresDbScope;
  readonly max?: number;
};

export type CreatePgPoolResult = {
  readonly pool: Pool;
  readonly sqlClient: PostgresSqlClient;
};

export function createPgPool(args: CreatePgPoolArgs): CreatePgPoolResult {
  const pinSearchPathEachQuery = postgresRejectsStartupSearchPathOption(
    args.connectionString
  );
  let connectionString = sanitizePostgresUrlForNodePg(args.connectionString);
  if (!pinSearchPathEachQuery) {
    connectionString = withPostgresSearchPathOption(
      connectionString,
      args.dbScope
    );
  }
  const pool = new PgPool({
    connectionString,
    max: args.max ?? 1,
    onConnect: (client) => {
      void setPgSessionSchema(client, args.dbScope);
    },
  });
  return {
    pool,
    sqlClient: new SqlClientImplPg(pool, args.dbScope, pinSearchPathEachQuery),
  };
}
