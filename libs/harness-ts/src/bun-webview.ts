// @io-wall-ok random network filesystem environment
import { localRoomService } from '@libs/room-app-shared-ts/local-room-service';
import { STACK_BILLING_TEST_KEY } from '@libs/sub-shared-ts/harness-constants';
import { createStripeClient } from '@pkgs/billing-stripe-server-ts/stripe-membership';
import { realTimeRuntime } from '@pkgs/harness-root-shared-ts/real-time-runtime';
import type {
  Ports,
  Runtime,
  Session,
} from '@pkgs/harness-root-shared-ts/runtime-types';
import { globalHttpFetch } from '@pkgs/http-client-shared-ts/global';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createWebSocketPubSub } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';
import { platformSocket } from '@pkgs/pubsub-websocket-shared-ts/socket';
import type { HarnessComposition } from './composition';
import type { ProductExtra } from './ports';
import { ensureRealStack } from './real-stack';
import { openHarnessServerSqlFromSeedBytes } from './sql';
import { sqlDataCheckpoint } from './sql-data-checkpoint';
import type { HarnessSql } from './sql-types';
import { sharedSqlClient } from './sql-types';

export type BunWebviewRuntimeOptions = {
  readonly composition: HarnessComposition;
};

type WebviewMode = 'seeded' | 'real' | 'stack';

function resolveMode(): WebviewMode {
  const mode = process.env['HARNESS_MODE']?.trim();
  if (mode === 'stack') return 'stack';
  if (mode === 'real' || mode === 'max') return 'real';
  return 'seeded';
}

async function openSeededServerSql(
  composition: HarnessComposition
): Promise<HarnessSql> {
  const { wallClock } = await import('@pkgs/clock-shared-ts/wall');
  const { ensureHarnessMockingbirdPostgresSeed } = await import(
    './boot-harness-mockingbird-postgres'
  );
  return openHarnessServerSqlFromSeedBytes(
    'harness_server',
    wallClock,
    (await ensureHarnessMockingbirdPostgresSeed(composition)).seedBytes
  );
}

function postgresHandle(pg: {
  readonly pool: Awaited<
    ReturnType<typeof import('./boot-harness-postgres').bootHarnessPostgres>
  >['pool'];
  readonly sqlClient: Awaited<
    ReturnType<typeof import('./boot-harness-postgres').bootHarnessPostgres>
  >['sqlClient'];
  stop(): Promise<void>;
}): HarnessSql {
  const shared = sharedSqlClient(pg.sqlClient);
  return {
    pool: pg.pool,
    get sqlClient() {
      return shared;
    },
    databaseName: 'harness_postgres',
    disconnect: () => pg.stop(),
    reset: () => Promise.resolve(),
    ...sqlDataCheckpoint(pg.sqlClient),
  };
}

async function openRealPostgresSql(
  composition: HarnessComposition
): Promise<HarnessSql> {
  const { isolatedPostgres } = await import('./isolated-postgres');
  await ensureRealStack();
  return postgresHandle(await isolatedPostgres(composition));
}

async function readRoomToken(dataDir: string): Promise<string> {
  const { readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  return await readFile(join(dataDir, 'room-service.token'), 'utf8');
}

function openStackServerEvents(
  session: Session,
  apiOrigin: string,
  roomToken: string
) {
  const serverEvents = createWebSocketPubSub({
    url: `${apiOrigin.replace(/^http/, 'ws')}/__pubsub-hub/service`,
    credentials: () => Promise.resolve({ serviceToken: roomToken.trim() }),
    openSocket: platformSocket(WebSocket),
    timers: session.ports.timers,
    random: session.ports.random,
    logger: createLogger({
      name: 'stack-fixtures',
      now: session.ports.clock.now,
    }),
  });
  session.onDispose(() => serverEvents.close());
  return serverEvents;
}

async function openStackExtra(
  session: Session
): Promise<
  Pick<
    ProductExtra,
    | 'sql'
    | 'ui'
    | 'http'
    | 'serverEvents'
    | 'serverRooms'
    | 'checkpointSqlFormat'
    | 'stackStripe'
  >
> {
  const { readStackAddresses } = await import('./stack-manifest');
  const { bootHarnessPostgres } = await import('./boot-harness-postgres');
  const addresses = await readStackAddresses();
  const roomToken = await readRoomToken(addresses.dataDir);
  const accountTag = crypto.randomUUID().slice(0, 8);
  const serverEvents = openStackServerEvents(
    session,
    addresses.apiOrigin,
    roomToken
  );
  process.env['VITE_API_URL'] = addresses.apiOrigin;
  return {
    serverEvents,
    serverRooms: localRoomService(
      addresses.apiOrigin,
      roomToken,
      globalHttpFetch
    ),
    stackStripe: createStripeClient(STACK_BILLING_TEST_KEY, {
      origin: addresses.billingOrigin,
      fetch: globalHttpFetch,
    }),
    checkpointSqlFormat: 'logical',
    sql: postgresHandle(await bootHarnessPostgres(addresses.databaseUrl)),
    ui: {
      kind: 'bun-webview' as const,
      webOrigin: addresses.webOrigin,
    },
    http: {
      kind: 'stack' as const,
      origin: addresses.apiOrigin,
      idpOrigins: addresses.idpOrigins,
      billingOrigin: addresses.billingOrigin,
      accountTag,
    },
  };
}

export function bunWebviewRuntime(
  opts: BunWebviewRuntimeOptions
): Runtime<Ports & ProductExtra> {
  const mode = resolveMode();
  return realTimeRuntime({
    network: mode === 'seeded' ? 'model' : 'none',
  }).with(async (session) => {
    if (mode === 'stack') {
      return {
        ...(await openStackExtra(session)),
        drainServerHttp: { current: () => Promise.resolve() },
      };
    }
    const sql =
      mode === 'real'
        ? await openRealPostgresSql(opts.composition)
        : await openSeededServerSql(opts.composition);
    const webOrigin =
      process.env['HARNESS_WEB_ORIGIN'] ?? 'http://127.0.0.1:8081';
    const apiOrigin = process.env['VITE_API_URL'] ?? 'http://127.0.0.1:8787';
    return {
      sql,
      ...(mode === 'real' ? { checkpointSqlFormat: 'logical' as const } : {}),
      ui: {
        kind: 'bun-webview' as const,
        webOrigin,
      },
      http: { kind: 'localhost' as const, origin: apiOrigin },
      drainServerHttp: { current: () => Promise.resolve() },
    };
  });
}
