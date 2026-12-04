import { createAuthServerAdapter } from '@pkgs/auth-inhouse-server-ts/create-auth-server-adapter';
import { createEmailInboxEmulator } from '@pkgs/auth-inhouse-server-ts/email-inbox-emulator';
import { reconcileIdpPostgres } from '@pkgs/auth-inhouse-server-ts/reconcile-idp-postgres';
import { reconcileIdpSqlite } from '@pkgs/auth-inhouse-server-ts/reconcile-idp-sqlite';
import type {
  Ports,
  Session,
} from '@pkgs/harness-root-shared-ts/runtime-types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { Hono } from 'hono';
import type { AuthIdps } from './providers';
import { idpForUrl, startIdpNodes } from './providers';
import {
  APPLE_CLIENT_ID,
  AUTH_SYSTEM_BASE_URL,
  AUTH_SYSTEM_PATH_PREFIX,
  AUTH_SYSTEM_SECRET,
  buildExampleApp,
  exampleAppServes,
} from './relying-party';
import type { AuthFabric, AuthStore } from './types';

function openSql(fabric: AuthFabric, seed: number): SqlClient {
  return fabric === 'mockingbird-sqlite'
    ? SqlClientImplMockingbirdSqlite.open({ seed })
    : SqlClientImplMockingbirdPostgres.open({ seed });
}

export async function migrateAuthSchema(
  fabric: AuthFabric,
  sqlClient: SqlClient
): Promise<void> {
  if (fabric === 'mockingbird-sqlite') {
    await reconcileIdpSqlite(sqlClient);
    return;
  }
  await reconcileIdpPostgres(sqlClient, {
    dbScope: createPostgresDbScope('public'),
    skipAdvisoryLock: true,
    alreadyInTransaction: false,
  });
}

type AppHost = {
  app: Hono | null;
  egress: HttpClient | null;
  mailless: Promise<Hono> | null;
};

type AppRoute = {
  readonly host: AppHost;
  readonly sql: SqlClient;
  readonly ports: Ports;
  readonly mail: { available: boolean };
};

async function serveApp(
  route: AppRoute,
  url: string,
  init?: RequestInit
): Promise<Response> {
  const { app, egress } = route.host;
  if (app === null || egress === null) {
    throw new Error('auth app is not up yet');
  }
  if (route.mail.available) return await app.request(url, init);
  const mailless = (route.host.mailless ??= buildExampleApp(
    route.sql,
    route.ports,
    egress,
    null
  ));
  return await (await mailless).request(url, init);
}

function egressVia(idps: AuthIdps): HttpClient {
  return {
    async fetch(input, init) {
      const url = String(input);
      const idp = idpForUrl(idps, url);
      if (idp === null) return new Response('not found', { status: 404 });
      return await idp.fetch(new Request(url, init));
    },
  };
}

export async function startStore(
  session: Session,
  opts: { readonly fabric: AuthFabric }
): Promise<AuthStore> {
  const { ports } = session;
  const seed = Math.floor(ports.rng.fork('sql').next() * 0xffffffff) || 1;
  const sql = openSql(opts.fabric, seed);
  await migrateAuthSchema(opts.fabric, sql);
  const inbox = createEmailInboxEmulator({ accepts: exampleAppServes });
  const mail = { available: true };
  const host: AppHost = { app: null, egress: null, mailless: null };
  const route: AppRoute = { host, sql, ports, mail };
  const toApp = async (url: string, init?: RequestInit): Promise<Response> =>
    await serveApp(route, url, init);
  const idps = await startIdpNodes({
    ports,
    egress: {
      fetch: (input, init) => toApp(String(input), init),
    },
  });
  const wire = async (url: string, init?: RequestInit): Promise<Response> => {
    const idp = idpForUrl(idps, url);
    return idp === null
      ? await toApp(url, init)
      : await idp.fetch(new Request(url, init));
  };
  const egress = egressVia(idps);
  host.egress = egress;
  host.app = await buildExampleApp(sql, ports, egress, inbox.delivery);
  return {
    fabric: opts.fabric,
    sql,
    inbox,
    mail,
    server: createAuthServerAdapter({
      getSql: () => sql,
      clock: ports.clock,
      createId: ports.createId,
      secret: AUTH_SYSTEM_SECRET,
    }),
    idps,
    appleClientId: APPLE_CLIENT_ID,
    fetch: async (path, init) =>
      await wire(
        `${AUTH_SYSTEM_BASE_URL}${AUTH_SYSTEM_PATH_PREFIX}${path}`,
        init
      ),
    wire,
  };
}
