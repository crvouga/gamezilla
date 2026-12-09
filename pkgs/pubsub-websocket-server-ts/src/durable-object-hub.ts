import type { Logger } from '@pkgs/logger-shared-ts/logger';
import {
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
} from '@pkgs/pubsub-websocket-shared-ts/wire';
import { type HubSocket, type HubStore, PubSubHub } from './hub';
import {
  decodeHubGrants,
  HUB_GRANTS_HEADER,
  HUB_PUBLISH_BATCH_PATH,
  HUB_PUBLISH_PATH,
  readHubPublish,
  readHubPublishBatch,
} from './hub-http';

type HibernatableSocket = WebSocket & {
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
};

type DurableObjectStorage = {
  get(key: string): Promise<unknown>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
  list(options: { readonly prefix: string }): Promise<Map<string, unknown>>;
};

export type HubDurableObjectState = {
  readonly storage: DurableObjectStorage;
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): WebSocket[];
  setWebSocketAutoResponse?(pair: unknown): void;
};

type UpgradeResponseInit = ResponseInit & { readonly webSocket: WebSocket };

export type HubDurableObjectConfig = {
  readonly createId: () => string;
  readonly logger: Logger;
};

declare const WebSocketPair:
  | (new () => readonly [WebSocket, WebSocket])
  | undefined;
declare const WebSocketRequestResponsePair:
  | (new (
      request: string,
      response: string
    ) => unknown)
  | undefined;

function webSocketPairCtor() {
  return typeof WebSocketPair === 'undefined' ? undefined : WebSocketPair;
}

function autoResponsePairCtor() {
  return typeof WebSocketRequestResponsePair === 'undefined'
    ? undefined
    : WebSocketRequestResponsePair;
}

function durableStore(storage: DurableObjectStorage): HubStore {
  return {
    get: (key) => storage.get(key),
    put: (entries) => storage.put({ ...entries }),
    delete: async (keys) => {
      for (let i = 0; i < keys.length; i += 128) {
        await storage.delete(keys.slice(i, i + 128));
      }
    },
    keys: async (prefix) => [...(await storage.list({ prefix })).keys()],
  };
}

function isHibernatableSocket(ws: WebSocket): ws is HibernatableSocket {
  return (
    'serializeAttachment' in ws &&
    typeof ws.serializeAttachment === 'function' &&
    'deserializeAttachment' in ws &&
    typeof ws.deserializeAttachment === 'function'
  );
}

function hibernatableOf(ws: WebSocket): HibernatableSocket {
  if (!isHibernatableSocket(ws)) {
    throw new Error('WebSocket does not support hibernation attachments');
  }
  return ws;
}

function connIdOf(ws: WebSocket): string | null {
  const attachment = hibernatableOf(ws).deserializeAttachment();
  if (typeof attachment !== 'object' || attachment === null) return null;
  const connId: unknown =
    'connId' in attachment ? attachment.connId : undefined;
  return typeof connId === 'string' ? connId : null;
}

function socketOf(
  ctx: HubDurableObjectState,
  connId: string
): HubSocket | null {
  const [ws] = ctx.getWebSockets(connId);
  if (ws === undefined) return null;
  return {
    send: (raw) => ws.send(raw),
    close: (code, reason) => ws.close(code, reason),
  };
}

function installAutoResponse(ctx: HubDurableObjectState): void {
  const Pair = autoResponsePairCtor();
  if (Pair === undefined) return;
  ctx.setWebSocketAutoResponse?.(new Pair(KEEPALIVE_PING, KEEPALIVE_PONG));
}

async function publishBatchOver(
  hub: PubSubHub,
  request: Request
): Promise<Response> {
  const messages = await readHubPublishBatch(request);
  if (messages === null) return new Response(null, { status: 400 });
  await hub.publishBatch(messages);
  return new Response(null, { status: 204 });
}

async function publishOver(
  hub: PubSubHub,
  request: Request
): Promise<Response> {
  const publish = await readHubPublish(request);
  if (publish === null) return new Response(null, { status: 400 });
  await hub.publish(publish.topic, publish.data);
  return new Response(null, { status: 204 });
}

async function acceptUpgrade(
  ctx: HubDurableObjectState,
  config: HubDurableObjectConfig,
  hub: PubSubHub,
  request: Request
): Promise<Response> {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }
  const grants = decodeHubGrants(request.headers.get(HUB_GRANTS_HEADER));
  const Pair = webSocketPairCtor();
  if (grants === undefined || Pair === undefined) {
    return new Response(null, { status: 400 });
  }
  const [client, server] = new Pair();
  const connId = config.createId();
  hibernatableOf(server).serializeAttachment({ connId });
  ctx.acceptWebSocket(server, [connId]);
  await hub.open(connId, grants);
  const upgrade: UpgradeResponseInit = { status: 101, webSocket: client };
  return new Response(null, upgrade);
}

export function createHubDurableObjectClass(config: HubDurableObjectConfig) {
  return class PubSubHubDurableObject {
    private readonly hub: PubSubHub;

    constructor(private readonly ctx: HubDurableObjectState) {
      this.hub = new PubSubHub({
        store: durableStore(ctx.storage),
        socket: (connId) => socketOf(ctx, connId),
        logger: config.logger,
      });
      installAutoResponse(ctx);
    }

    async fetch(request: Request): Promise<Response> {
      const path = new URL(request.url).pathname;
      if (path === HUB_PUBLISH_PATH && request.method === 'POST') {
        return await publishOver(this.hub, request);
      }
      if (path === HUB_PUBLISH_BATCH_PATH && request.method === 'POST') {
        return await publishBatchOver(this.hub, request);
      }
      return await acceptUpgrade(this.ctx, config, this.hub, request);
    }

    async webSocketMessage(
      ws: WebSocket,
      message: string | ArrayBuffer
    ): Promise<void> {
      const connId = connIdOf(ws);
      if (connId === null || typeof message !== 'string') return;
      await this.hub.message(connId, message);
    }

    async webSocketClose(ws: WebSocket): Promise<void> {
      const connId = connIdOf(ws);
      if (connId !== null) await this.hub.close(connId);
    }

    async webSocketError(ws: WebSocket): Promise<void> {
      await this.webSocketClose(ws);
    }
  };
}
