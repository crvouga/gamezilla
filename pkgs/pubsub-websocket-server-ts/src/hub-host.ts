import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import {
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
} from '@pkgs/pubsub-websocket-shared-ts/wire';
import { type HubSocket, PubSubHub } from './hub';
import {
  decodeHubGrants,
  HUB_GRANTS_HEADER,
  HUB_PUBLISH_BATCH_PATH,
  HUB_PUBLISH_PATH,
  readHubPublish,
  readHubPublishBatch,
} from './hub-http';
import type { HubNamespace } from './hub-publisher';
import { createMemoryHubStore } from './memory-hub-store';

export type HubSocketData = {
  readonly connId: string;
  readonly grants: readonly Topic[] | null;
};

type ListenerSocket = {
  send(raw: string): void;
  close(code?: number, reason?: string): void;
};

type HostArgs = {
  readonly createId: () => string;
  readonly logger: Logger;
  readonly upgradeHeader: string;
  readonly publishVia?: (request: Request) => Promise<Response>;
};

function listenerSocketOf(
  sockets: ReadonlyMap<string, ListenerSocket>,
  connId: string
): HubSocket | null {
  const ws = sockets.get(connId);
  if (ws === undefined) return null;
  return {
    send: (raw) => ws.send(raw),
    close: (code, reason) => ws.close(code, reason),
  };
}

function isBatchPublish(request: Request): boolean {
  return new URL(request.url).pathname.endsWith(HUB_PUBLISH_BATCH_PATH);
}

function isPublishRequest(request: Request): boolean {
  const path = new URL(request.url).pathname;
  return (
    request.method === 'POST' &&
    (path === HUB_PUBLISH_PATH || path === HUB_PUBLISH_BATCH_PATH)
  );
}

async function publishTo(hub: PubSubHub, request: Request): Promise<Response> {
  if (isBatchPublish(request)) {
    const messages = await readHubPublishBatch(request);
    if (messages === null) return new Response(null, { status: 400 });
    await hub.publishBatch(messages);
    return new Response(null, { status: 204 });
  }
  const body = await readHubPublish(request);
  if (body === null) return new Response(null, { status: 400 });
  await hub.publish(body.topic, body.data);
  return new Response(null, { status: 204 });
}

function admitTicket(
  args: HostArgs,
  pending: Map<string, HubSocketData>,
  request: Request
): Response {
  const grants = decodeHubGrants(request.headers.get(HUB_GRANTS_HEADER));
  const ticket = request.headers.get(args.upgradeHeader) ?? '';
  if (grants === undefined || ticket.length === 0) {
    return new Response(null, { status: 400 });
  }
  pending.set(ticket, { connId: args.createId(), grants });
  return new Response(null, { status: 101 });
}

function hubNamespace(
  admit: (request: Request) => Response,
  publish: (request: Request) => Promise<Response>
): HubNamespace {
  return {
    idFromName: (name) => ({ name }),
    get: () => ({
      fetch: async (request) => {
        if (!isPublishRequest(request)) return admit(request);
        return await publish(request);
      },
    }),
  };
}

export function createHubHost(args: HostArgs) {
  const sockets = new Map<string, ListenerSocket>();
  const pending = new Map<string, HubSocketData>();
  const hub = new PubSubHub({
    store: createMemoryHubStore(),
    socket: (connId) => listenerSocketOf(sockets, connId),
    logger: args.logger,
  });
  const publish = (request: Request) => publishTo(hub, request);
  const namespace = hubNamespace(
    (request) => admitTicket(args, pending, request),
    args.publishVia ?? publish
  );

  return {
    namespace,
    publish,
    async publishDirect(topic: Topic, data: unknown): Promise<void> {
      await hub.publish(topic, JSON.stringify(data));
    },
    takeUpgrade(ticket: string): HubSocketData | undefined {
      const data = pending.get(ticket);
      pending.delete(ticket);
      return data;
    },
    service(): HubSocketData {
      return { connId: args.createId(), grants: null };
    },
    async open(data: HubSocketData, ws: ListenerSocket): Promise<void> {
      sockets.set(data.connId, ws);
      await hub.open(data.connId, data.grants);
    },
    async message(
      data: HubSocketData,
      raw: string,
      ws: ListenerSocket
    ): Promise<void> {
      if (raw === KEEPALIVE_PING) {
        ws.send(KEEPALIVE_PONG);
        return;
      }
      await hub.message(data.connId, raw);
    },
    async close(data: HubSocketData): Promise<void> {
      sockets.delete(data.connId);
      await hub.close(data.connId);
    },
  };
}
