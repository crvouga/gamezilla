import type { Logger } from '@pkgs/logger-shared-ts/logger';
import {
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
} from '@pkgs/pubsub-websocket-shared-ts/wire';
import { type HubSocket, type HubStore, PubSubHub } from './hub';
import {
  decodeHubGrants,
  HUB_GRANTS_HEADER,
  HUB_PUBLISH_PATH,
  readHubPublish,
} from './hub-http';

/**
 * The Durable Object surface the hub uses. Declared structurally, as the
 * room adapter does, because `@cloudflare/workers-types` conflicts with the
 * DOM types the web build shares.
 */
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

type WorkersGlobals = {
  readonly WebSocketPair?: new () => readonly [WebSocket, WebSocket];
  readonly WebSocketRequestResponsePair?: new (
    request: string,
    response: string
  ) => unknown;
};

export type HubDurableObjectConfig = {
  readonly createId: () => string;
  readonly logger: Logger;
};

function durableStore(storage: DurableObjectStorage): HubStore {
  return {
    get: (key) => storage.get(key),
    put: (entries) => storage.put({ ...entries }),
    delete: async (keys) => {
      // The storage API deletes at most 128 keys per call.
      for (let i = 0; i < keys.length; i += 128) {
        await storage.delete(keys.slice(i, i + 128));
      }
    },
    keys: async (prefix) => [...(await storage.list({ prefix })).keys()],
  };
}

function connIdOf(ws: WebSocket): string | null {
  const attachment = (ws as HibernatableSocket).deserializeAttachment();
  if (typeof attachment !== 'object' || attachment === null) return null;
  const connId = (attachment as { connId?: unknown }).connId;
  return typeof connId === 'string' ? connId : null;
}

/**
 * The pub/sub hub as a Durable Object class. Sockets are accepted through
 * the WebSocket Hibernation API and subscriptions live in the object's
 * storage, so an idle connection keeps nothing in memory and costs nothing
 * while it waits; the runtime answers keepalives without waking it.
 */
export function createHubDurableObjectClass(config: HubDurableObjectConfig) {
  return class PubSubHubDurableObject {
    private readonly hub: PubSubHub;

    constructor(private readonly ctx: HubDurableObjectState) {
      this.hub = new PubSubHub({
        store: durableStore(ctx.storage),
        socket: (connId) => this.socket(connId),
        logger: config.logger,
      });
      const Pair = (globalThis as WorkersGlobals).WebSocketRequestResponsePair;
      if (Pair !== undefined) {
        ctx.setWebSocketAutoResponse?.(
          new Pair(KEEPALIVE_PING, KEEPALIVE_PONG)
        );
      }
    }

    async fetch(request: Request): Promise<Response> {
      const path = new URL(request.url).pathname;
      if (path === HUB_PUBLISH_PATH && request.method === 'POST') {
        const publish = await readHubPublish(request);
        if (publish === null) return new Response(null, { status: 400 });
        await this.hub.publish(publish.topic, publish.data);
        return new Response(null, { status: 204 });
      }
      return await this.accept(request);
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

    private async accept(request: Request): Promise<Response> {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const grants = decodeHubGrants(request.headers.get(HUB_GRANTS_HEADER));
      const Pair = (globalThis as WorkersGlobals).WebSocketPair;
      if (grants === undefined || Pair === undefined) {
        return new Response(null, { status: 400 });
      }
      const [client, server] = new Pair();
      const connId = config.createId();
      (server as HibernatableSocket).serializeAttachment({ connId });
      this.ctx.acceptWebSocket(server, [connId]);
      await this.hub.open(connId, grants);
      return new Response(null, {
        status: 101,
        webSocket: client,
      } as ResponseInit & { webSocket: WebSocket });
    }

    private socket(connId: string): HubSocket | null {
      const [ws] = this.ctx.getWebSockets(connId);
      if (ws === undefined) return null;
      return {
        send: (raw) => ws.send(raw),
        close: (code, reason) => ws.close(code, reason),
      };
    }
  };
}
