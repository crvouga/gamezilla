#!/usr/bin/env bun

// @io-wall-ok random network process environment

import workerHandler from '@apps/product-api-ts/server';
import { ensureWorkerTelemetry } from '@apps/product-api-ts/worker-telemetry';
import type { ApiWorkerEnv, RoomNamespace } from '@libs/app-root-shared-ts/env';
import type { ExecutionContext } from '@libs/app-root-shared-ts/worker-handler';
import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { localRoomServiceRequest } from '@libs/room-app-shared-ts/local-room-service';
import { composeRoomModules } from '@libs/spaces-shared-ts/load-game-plugins';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { runHttpInvocation } from '@pkgs/http-client-shared-ts/run-http-invocation';
import { createScopedHttpClient } from '@pkgs/http-client-shared-ts/scoped-http-client';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  ATTR,
  type Attributes,
} from '@pkgs/observability-root-shared-ts/attributes';
import { withSpan } from '@pkgs/observability-root-shared-ts/span';
import type { BunRoomSocketData } from '@pkgs/room-adapter-bun-server-ts/bun-room-host';
import { createBunRoomHost } from '@pkgs/room-adapter-bun-server-ts/bun-room-host';
import {
  decodeRoomGrants,
  ROOM_GRANTS_HEADER,
} from '@pkgs/room-root-server-ts/grants-header';
import { prepareTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  createLocalPubSubHub,
  LOCAL_PUBSUB_PUBLISH_PATH,
  LOCAL_PUBSUB_SERVICE_PATH,
  type PubSubSocketData,
} from './local-pubsub-hub';

const PORT = Number(process.env['API_NODE_PORT'] ?? 0);
const NODE_ID = process.env['API_NODE_ID'] ?? 'api-a';
const UPGRADE_HEADER = 'x-bun-room-upgrade';
const log = createLogger({ name: 'api-node', now: wallClock.now });

type SocketData =
  | { readonly kind: 'room'; readonly room: BunRoomSocketData }
  | { readonly kind: 'pubsub'; readonly pubsub: PubSubSocketData };

function socketAttributes(data: BunRoomSocketData): Attributes {
  return {
    [ATTR.USER_ID]: data.actor.id,
    [ATTR.APP_ROOM_TOPIC]: data.topic,
    [ATTR.APP_ROOM_MODULE]: data.moduleName,
    [ATTR.APP_ROOM_CONNECTION_ID]: data.connId,
  };
}

async function observeRoomCall<T>(
  name: string,
  attributes: Attributes,
  run: () => Promise<T>
): Promise<T> {
  return runHttpInvocation(localHttp, async (waitUntil) => {
    const telemetry = ensureWorkerTelemetry(
      workerEnv(),
      () => crypto.randomUUID(),
      localHttp
    );
    try {
      return await withSpan(name, run, attributes);
    } finally {
      telemetry.flushWith(waitUntil);
    }
  });
}

await prepareTurnGames(TURN_GAMES);

const rooms = createBunRoomHost({
  modules: composeRoomModules(
    GAME_DEFINITIONS,
    () => wallClock.now(),
    Math.random
  ),
  authorize: createSpaceRoomAuthorizer(GAME_DEFINITIONS),
  clock: wallClock,
  timers: wallTimers,
  createId: () => crypto.randomUUID(),
  enqueueWake: (topic, work) => {
    void observeRoomCall(
      'room.schedule',
      { [ATTR.APP_ROOM_TOPIC]: topic },
      work
    ).catch((error: unknown) => {
      log.error('room schedule failed', {
        error,
        [ATTR.APP_ROOM_TOPIC]: topic,
      });
    });
  },
});

const pendingUpgrades = new Map<string, BunRoomSocketData>();

const roomTopics = new WeakMap<object, string>();

function answerRoomUpgrade(topic: string, request: Request): Response {
  const url = new URL(request.url);
  const ticket = request.headers.get(UPGRADE_HEADER) ?? '';
  const data = rooms.accept({
    topic,
    moduleName: url.searchParams.get('module') ?? '',
    actorId: request.headers.get('x-actor-id') ?? '',
    clientId: request.headers.get('x-actor-client-id') ?? crypto.randomUUID(),
    grants: decodeRoomGrants(request.headers.get(ROOM_GRANTS_HEADER)),
  });
  if (data === null || ticket.length === 0) {
    return new Response('unknown room module', { status: 400 });
  }
  pendingUpgrades.set(ticket, data);
  return new Response(null, { status: 101 });
}

const roomNamespace: RoomNamespace = {
  idFromName: (name) => {
    const id = { name };
    roomTopics.set(id, name);
    return id;
  },
  get: (id) => ({
    fetch: (request) => {
      const topic = roomTopics.get(id) ?? '';
      if (new URL(request.url).pathname === '/room-service') {
        return fetch(
          localRoomServiceRequest(
            request,
            process.env['API_URL'],
            process.env['LOCAL_ROOM_SERVICE_TOKEN'] ?? ''
          )
        );
      }
      return Promise.resolve(answerRoomUpgrade(topic, request));
    },
  }),
};

const pubsubHub = createLocalPubSubHub({
  apiOrigin: process.env['API_URL'],
  serviceToken: process.env['LOCAL_ROOM_SERVICE_TOKEN'] ?? '',
  createId: () => crypto.randomUUID(),
  logger: createLogger({ name: 'pubsub-hub', now: wallClock.now }),
  upgradeHeader: UPGRADE_HEADER,
});

function workerEnv(): ApiWorkerEnv {
  return {
    ...process.env,
    ROOM: roomNamespace,
    PUBSUB_HUB: pubsubHub.namespace,
  };
}

const wallFetch = globalThis.fetch;
const localHttp = createScopedHttpClient({ fetch: wallFetch });
globalThis.fetch = Object.assign(localHttp.fetch, {
  preconnect: wallFetch.preconnect,
});

async function runWorkerRequest(request: Request): Promise<Response> {
  return runHttpInvocation(localHttp, (waitUntil) => {
    const executionContext = {
      waitUntil,
      passThroughOnException: () => undefined,
    } as unknown as ExecutionContext;
    return workerHandler.fetch(request, workerEnv(), executionContext);
  });
}

function isUpgrade(request: Request): boolean {
  return (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket';
}

async function routeUpgrade(
  request: Request
): Promise<{ readonly routed: Response; readonly data?: SocketData }> {
  const ticket = crypto.randomUUID();
  const headers = new Headers(request.headers);
  headers.set(UPGRADE_HEADER, ticket);
  const routed = await runWorkerRequest(new Request(request, { headers }));
  const room = pendingUpgrades.get(ticket);
  pendingUpgrades.delete(ticket);
  const pubsub = pubsubHub.takeUpgrade(ticket);
  if (routed.status !== 101) return { routed };
  if (room !== undefined) return { routed, data: { kind: 'room', room } };
  if (pubsub !== undefined) return { routed, data: { kind: 'pubsub', pubsub } };
  return { routed };
}

const server = Bun.serve<SocketData>({
  port: PORT,
  hostname: '127.0.0.1',
  idleTimeout: 60,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__room-service') {
      const token = process.env['LOCAL_ROOM_SERVICE_TOKEN'];
      if (!token || request.headers.get('x-room-service-token') !== token)
        return new Response(null, { status: 403 });
      return observeRoomCall(
        'room.service',
        {
          [ATTR.APP_ROOM_TOPIC]: url.searchParams.get('topic') ?? '',
          [ATTR.APP_ROOM_MODULE]: url.searchParams.get('module') ?? '',
        },
        () =>
          rooms.service(
            url.searchParams.get('topic') ?? '',
            url.searchParams.get('module') ?? '',
            request
          )
      );
    }
    if (url.pathname === LOCAL_PUBSUB_PUBLISH_PATH) {
      return await pubsubHub.publish(request);
    }
    if (url.pathname === LOCAL_PUBSUB_SERVICE_PATH && isUpgrade(request)) {
      const pubsub = pubsubHub.admitService(request);
      if (pubsub === null) return new Response(null, { status: 403 });
      if (server.upgrade(request, { data: { kind: 'pubsub', pubsub } }))
        return undefined as never;
      return new Response('websocket upgrade failed', { status: 500 });
    }
    const wantsSocket =
      (url.pathname === '/api/room' || url.pathname === '/api/pubsub') &&
      isUpgrade(request);
    if (!wantsSocket) {
      return await runWorkerRequest(request);
    }
    const { routed, data } = await routeUpgrade(request);
    if (data === undefined) return routed;
    if (server.upgrade(request, { data })) return undefined as never;
    return new Response('websocket upgrade failed', { status: 500 });
  },
  websocket: {
    async open(ws) {
      const data = ws.data;
      if (data.kind === 'pubsub') {
        await pubsubHub.open(data.pubsub, ws);
        return;
      }
      try {
        await observeRoomCall(
          'room.websocket.open',
          socketAttributes(data.room),
          () =>
            rooms.open(
              data.room,
              (raw) => {
                ws.send(raw);
              },
              () => ws.close()
            )
        );
      } catch {
        ws.close(1011, 'Room unavailable');
      }
    },
    async message(ws, message) {
      const data = ws.data;
      if (data.kind === 'pubsub') {
        await pubsubHub.message(data.pubsub, String(message), ws);
        return;
      }
      try {
        await observeRoomCall(
          'room.websocket.message',
          socketAttributes(data.room),
          () => rooms.message(data.room, String(message))
        );
      } catch {
        ws.close(1011, 'Room unavailable');
      }
    },
    close(ws) {
      const data = ws.data;
      if (data.kind === 'pubsub') {
        void pubsubHub.close(data.pubsub);
        return;
      }
      try {
        rooms.close(data.room);
      } catch (error) {
        log.error('room close failed', {
          error,
          ...socketAttributes(data.room),
        });
      }
    },
  },
});

process.stdout.write(
  `${JSON.stringify({ node: NODE_ID, origin: server.url.origin })}\n`
);

const stop = (): void => {
  rooms.dispose();
  void server.stop(true).then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
