// @io-wall-ok clock timers network
import { workerWallPorts } from '@apps/synthetic-population-worker-ts/wall-io';
import { createWorkerRpc } from '@apps/synthetic-population-worker-ts/worker-rpc';
import {
  matchRoomGame,
  matchRoomTopic,
} from '@libs/game-matchmaking-shared-ts/match-room';
import { createHarness } from '@libs/harness-ts/create-harness';
import { localhostRoomBridge } from '@libs/harness-ts/localhost-room-bridge';
import {
  forwardHarnessRoomRequest,
  type HarnessRoomSocket,
  harnessRoomSocketHandlers,
} from '@libs/harness-ts/localhost-room-upgrade';
import { APP_COMPOSITION } from '@libs/runtime-harness-ts/app-composition';
import { SyntheticPopulationAdministration } from '@libs/synthetic-population-server-ts/synthetic-population-administration';
import { SyntheticPopulationRepository } from '@libs/synthetic-population-server-ts/synthetic-population-repository';
import { realTimeRuntime } from '@pkgs/harness-root-shared-ts/real-time-runtime';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { lostMoveAcknowledgement } from './lost-acknowledgement';
import {
  PUBSUB_UPGRADE_HEADER,
  type PubSubSocket,
  runtimePubSub,
} from './runtime-pubsub';

type BackendSocket = HarnessRoomSocket | PubSubSocket;
type Harness = Awaited<ReturnType<typeof createHarness>>;
type Bridge = ReturnType<typeof localhostRoomBridge>;
type Messaging = ReturnType<typeof runtimePubSub>;
type Wall = ReturnType<typeof workerWallPorts>;
type Serve = (
  request: Request,
  upgrade: (data: BackendSocket) => boolean
) => Promise<Response | undefined>;
type RequestLog = { path: string; status: number | null }[];
type Gateway = { serve: Serve; bridge: Bridge | null };
type RouterPorts = {
  wall: Wall;
  messaging: Messaging;
  bridge: Bridge;
  forward: (request: Request) => Promise<Response>;
};

function isUpgrade(request: Request): boolean {
  return request.headers.get('upgrade')?.toLowerCase() === 'websocket';
}

function isRoomSocket(
  ws: Bun.ServerWebSocket<BackendSocket>
): ws is Bun.ServerWebSocket<HarnessRoomSocket> {
  return !('pubsub' in ws.data);
}

function isPubSubSocket(
  ws: Bun.ServerWebSocket<BackendSocket>
): ws is Bun.ServerWebSocket<PubSubSocket> {
  return 'pubsub' in ws.data;
}

export async function runtimeBackend(desired: number) {
  const cleanup = new AsyncDisposableStack();
  try {
    return await openRuntimeBackend(desired, cleanup);
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}

function backendWebSocket(
  messaging: Messaging,
  rooms: Bun.WebSocketHandler<HarnessRoomSocket>
): Bun.WebSocketHandler<BackendSocket> {
  return {
    open(ws) {
      if (isRoomSocket(ws)) return rooms.open?.(ws);
      if (isPubSubSocket(ws)) return messaging.host.open(ws.data.pubsub, ws);
    },
    message(ws, message) {
      if (isRoomSocket(ws)) return rooms.message(ws, message);
      if (isPubSubSocket(ws))
        return messaging.host.message(ws.data.pubsub, String(message), ws);
    },
    close(ws, code, reason) {
      if (isRoomSocket(ws)) return rooms.close?.(ws, code, reason);
      if (isPubSubSocket(ws)) return messaging.host.close(ws.data.pubsub);
    },
  };
}

async function pubSubRoute(
  ports: RouterPorts,
  request: Request,
  upgrade: (data: BackendSocket) => boolean
): Promise<Response | undefined> {
  const ticket = ports.wall.createId();
  const headers = new Headers(request.headers);
  headers.set(PUBSUB_UPGRADE_HEADER, ticket);
  const response = await ports.forward(new Request(request, { headers }));
  const pubsub = ports.messaging.host.takeUpgrade(ticket);
  if (response.status !== 101 || pubsub === undefined) return response;
  if (upgrade({ pubsub })) return undefined;
  return new Response('Live-update upgrade failed', { status: 500 });
}

function createRouter(ports: RouterPorts): Serve {
  return async (request, upgrade) => {
    if (new URL(request.url).pathname === '/api/pubsub' && isUpgrade(request))
      return pubSubRoute(ports, request, upgrade);
    return forwardHarnessRoomRequest(request, {
      bridge: ports.bridge,
      createId: ports.wall.createId,
      forward: ports.forward,
      upgrade: (transport) => upgrade({ transport }),
    });
  };
}

function harnessForward(
  harness: Harness,
  requests: RequestLog,
  acknowledgement: ReturnType<typeof lostMoveAcknowledgement>
): (request: Request) => Promise<Response> {
  return async (request) => {
    const entry: RequestLog[number] = {
      path: new URL(request.url).pathname,
      status: null,
    };
    requests.push(entry);
    const move = await acknowledgement.observe(request);
    const response = await harness.loadBalancer.fetchFrom(
      'synthetic-population-worker'
    )(request);
    entry.status = response.status;
    return acknowledgement.disrupt(move, response);
  };
}

async function configureAdministration(
  repository: SyntheticPopulationRepository,
  administration: SyntheticPopulationAdministration,
  desired: number,
  wall: Wall
): Promise<void> {
  const config = await repository.config();
  await administration.configure(
    {
      ...config,
      desired,
      capacityPerWorker: Math.max(1, desired),
      actionIntervalMs: 500,
    },
    wall.createId()
  );
}

function backendQueries(harness: Harness) {
  return {
    async liveGames() {
      const games = await harness.serverSql.sqlClient.query(
        sql<{
          id: string;
        }>`SELECT id FROM chess_multiplayer_games WHERE deleted_at IS NULL`
      );
      return Promise.all(
        games.map(async (game) =>
          matchRoomGame(
            await harness.roomNode.services.read(matchRoomTopic(game.id))
          )
        )
      );
    },
    async matchmakingDiagnostics() {
      const db = harness.serverSql.sqlClient;
      return {
        deliveries: await db.query(
          sql<
            Record<string, unknown>
          >`SELECT consumer_id, attempts, last_error FROM outbox_deliveries WHERE last_error IS NOT NULL`
        ),
        searches: await db.query(
          sql<
            Record<string, unknown>
          >`SELECT standing, time_control FROM chess_opponent_searches WHERE deleted_at IS NULL`
        ),
        games: await db.query(
          sql<
            Record<string, unknown>
          >`SELECT id, outcome, setup_ready FROM chess_multiplayer_games WHERE deleted_at IS NULL`
        ),
      };
    },
    async acceptedGameMoves() {
      return harness.serverSql.sqlClient.query(sql<{
        owner_id: string;
        game_id: string;
      }>`
        SELECT owner_id, game_id FROM chess_multiplayer_commands
        WHERE kind = ${'move'} AND deleted_at IS NULL`);
    },
    async moveEffects(requestId: string) {
      return harness.serverSql.sqlClient.query(
        sql<{
          count: number;
        }>`SELECT COUNT(*) AS count FROM chess_multiplayer_commands WHERE request_id = ${requestId} AND deleted_at IS NULL`
      );
    },
    async replaceStoredCheckpoint(userId: string, value: unknown) {
      await harness.serverSql.sqlClient.run(
        sql`UPDATE population_users SET checkpoint = ${JSON.stringify(value)} WHERE id = ${userId}`
      );
    },
  };
}

function startBackendServer(
  messaging: Messaging,
  gateway: Gateway,
  cleanup: AsyncDisposableStack
) {
  const rooms = harnessRoomSocketHandlers({
    close: (transport) => gateway.bridge?.close(transport),
  });
  const server = Bun.serve<BackendSocket>({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request, listener) =>
      gateway.serve(request, (data) => listener.upgrade(request, { data })),
    websocket: backendWebSocket(messaging, rooms),
  });
  cleanup.defer(() => {
    gateway.bridge?.dispose();
    return server.stop();
  });
  return server;
}

function backendStores(
  harness: Harness,
  ports: ConstructorParameters<typeof SyntheticPopulationRepository>[1]
) {
  return {
    repository: new SyntheticPopulationRepository(
      harness.serverSql.sqlClient,
      ports
    ),
    administration: new SyntheticPopulationAdministration(
      harness.serverSql.sqlClient,
      ports
    ),
  };
}

async function openBackendSession(
  cleanup: AsyncDisposableStack,
  offset: { ms: number }
) {
  const session = await realTimeRuntime({ network: 'model' })
    .with((source) => ({
      clock: { now: () => source.ports.clock.now() + offset.ms },
    }))
    .open(7221);
  cleanup.defer(() => session.dispose());
  return session;
}

async function openRuntimeBackend(
  desired: number,
  cleanup: AsyncDisposableStack
) {
  const offset = { ms: 0 };
  const session = await openBackendSession(cleanup, offset);
  const wall = workerWallPorts();
  const token = `${wall.createId()}-${wall.createId()}`;
  const gateway: Gateway = {
    serve: async () => new Response('The backend is starting', { status: 503 }),
    bridge: null,
  };
  const services = new AsyncDisposableStack();
  cleanup.defer(() => services.disposeAsync());
  const messaging = runtimePubSub(wall);
  services.defer(() => messaging.close());
  const server = startBackendServer(messaging, gateway, cleanup);
  const harness = await createHarness(session, {
    composition: APP_COMPOSITION,
    serverEvents: messaging.events,
    secretValues: {
      POPULATION_WORKER_TOKEN: token,
      WEB_CLIENT_ORIGIN: server.url.origin,
    },
  });
  services.defer(() => harness.dispose());
  await harness.spawnServer();
  const roomBridge = localhostRoomBridge(harness);
  gateway.bridge = roomBridge;
  harness.setRoomNamespace(roomBridge.namespace);
  harness.setPubSubNamespace(messaging.host.namespace);
  const { repository, administration } = backendStores(harness, {
    ...session.ports,
    notify: async () => undefined,
  });
  await configureAdministration(repository, administration, desired, wall);
  const requests: RequestLog = [];
  const acknowledgement = lostMoveAcknowledgement();
  gateway.serve = createRouter({
    wall,
    messaging,
    bridge: roomBridge,
    forward: harnessForward(harness, requests, acknowledgement),
  });
  return {
    origin: server.url.origin,
    rpc: createWorkerRpc(server.url.origin, token, wall.http),
    workerToken: token,
    wall,
    repository,
    administration,
    requests,
    acknowledgement,
    ...backendQueries(harness),
    advanceServerTime(ms: number) {
      offset.ms += ms;
    },
    close: () => cleanup.disposeAsync(),
  };
}
