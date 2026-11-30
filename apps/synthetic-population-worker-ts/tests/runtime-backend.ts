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

function isUpgrade(request: Request): boolean {
  return request.headers.get('upgrade')?.toLowerCase() === 'websocket';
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

async function openRuntimeBackend(
  desired: number,
  cleanup: AsyncDisposableStack
) {
  let elapsedMs = 0;
  const session = await realTimeRuntime({ network: 'model' })
    .with((source) => ({
      clock: { now: () => source.ports.clock.now() + elapsedMs },
    }))
    .open(7221);
  cleanup.defer(() => session.dispose());
  const wall = workerWallPorts();
  const token = `${wall.createId()}-${wall.createId()}`;
  // As deployed, a Synthetic User's application runs on an origin the API
  // trusts: sign-in links are only ever minted for a trusted callback.
  let bridge: ReturnType<typeof localhostRoomBridge> | null = null;
  let serve: (
    request: Request,
    upgrade: (data: BackendSocket) => boolean
  ) => Promise<Response | undefined> = async () =>
    new Response('The backend is starting', { status: 503 });
  const services = new AsyncDisposableStack();
  cleanup.defer(() => services.disposeAsync());
  const messaging = runtimePubSub(wall);
  services.defer(() => messaging.close());
  const rooms = harnessRoomSocketHandlers({
    close: (transport) => bridge?.close(transport),
  });
  const server = Bun.serve<BackendSocket>({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request, listener) =>
      serve(request, (data) => listener.upgrade(request, { data })),
    websocket: {
      open: (ws) =>
        'pubsub' in ws.data
          ? messaging.host.open(ws.data.pubsub, ws)
          : rooms.open?.(ws as Bun.ServerWebSocket<HarnessRoomSocket>),
      message: (ws, message) =>
        'pubsub' in ws.data
          ? messaging.host.message(ws.data.pubsub, String(message), ws)
          : rooms.message(
              ws as Bun.ServerWebSocket<HarnessRoomSocket>,
              message
            ),
      close: (ws, code, reason) =>
        'pubsub' in ws.data
          ? messaging.host.close(ws.data.pubsub)
          : rooms.close?.(
              ws as Bun.ServerWebSocket<HarnessRoomSocket>,
              code,
              reason
            ),
    },
  });
  // Drain admitted HTTP work while its harness and broker are still alive.
  cleanup.defer(() => {
    bridge?.dispose();
    return server.stop();
  });
  const harness = await createHarness(session, {
    composition: APP_COMPOSITION,
    serverEvents: messaging.events,
    secretValues: {
      POPULATION_WORKER_TOKEN: token,
      WEB_CLIENT_ORIGIN: server.url.origin,
      // Realm devices find the live-update socket on the API's own origin.
      API_URL: server.url.origin,
    },
  });
  services.defer(() => harness.dispose());
  await harness.spawnServer();
  bridge = localhostRoomBridge(harness);
  harness.setRoomNamespace(bridge.namespace);
  harness.setPubSubNamespace(messaging.host.namespace);
  const ports = { ...session.ports, notify: async () => undefined };
  const repository = new SyntheticPopulationRepository(
    harness.serverSql.sqlClient,
    ports
  );
  const config = await repository.config();
  const administration = new SyntheticPopulationAdministration(
    harness.serverSql.sqlClient,
    ports
  );
  await administration.configure(
    {
      ...config,
      desired,
      capacityPerWorker: Math.max(1, desired),
      actionIntervalMs: 500,
    },
    wall.createId()
  );
  const requests: { path: string; status: number | null }[] = [];
  const acknowledgement = lostMoveAcknowledgement();
  const forward = async (request: Request) => {
    const entry = {
      path: new URL(request.url).pathname,
      status: null as number | null,
    };
    requests.push(entry);
    const move = await acknowledgement.observe(request);
    const response = await harness.loadBalancer.fetchFrom(
      'synthetic-population-worker'
    )(request);
    entry.status = response.status;
    return acknowledgement.disrupt(move, response);
  };
  const roomBridge = bridge;
  serve = async (request, upgrade) => {
    if (new URL(request.url).pathname === '/api/pubsub' && isUpgrade(request)) {
      const ticket = wall.createId();
      const headers = new Headers(request.headers);
      headers.set(PUBSUB_UPGRADE_HEADER, ticket);
      const response = await forward(new Request(request, { headers }));
      const pubsub = messaging.host.takeUpgrade(ticket);
      if (response.status !== 101 || pubsub === undefined) return response;
      if (upgrade({ pubsub })) return undefined;
      return new Response('Live-update upgrade failed', { status: 500 });
    }
    return forwardHarnessRoomRequest(request, {
      bridge: roomBridge,
      createId: wall.createId,
      forward,
      upgrade: (transport) => upgrade({ transport }),
    });
  };
  const rpc = createWorkerRpc(server.url.origin, token, wall.http);
  return {
    origin: server.url.origin,
    rpc,
    workerToken: token,
    wall,
    repository,
    administration,
    requests,
    acknowledgement,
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
    advanceServerTime(ms: number) {
      elapsedMs += ms;
    },
    async replaceStoredCheckpoint(userId: string, value: unknown) {
      await harness.serverSql.sqlClient.run(
        sql`UPDATE population_users SET checkpoint = ${JSON.stringify(value)} WHERE id = ${userId}`
      );
    },
    close: () => cleanup.disposeAsync(),
  };
}
