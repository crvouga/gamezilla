import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import {
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
} from '@pkgs/pubsub-websocket-shared-ts/wire';
import { PubSubHub } from './hub';
import {
  decodeHubGrants,
  HUB_GRANTS_HEADER,
  HUB_PUBLISH_PATH,
  readHubPublish,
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

export function createHubHost(args: {
  readonly createId: () => string;
  readonly logger: Logger;
  readonly upgradeHeader: string;
  readonly publishVia?: (request: Request) => Promise<Response>;
}) {
  const sockets = new Map<string, ListenerSocket>();
  const pending = new Map<string, HubSocketData>();
  const hub = new PubSubHub({
    store: createMemoryHubStore(),
    socket: (connId) => {
      const ws = sockets.get(connId);
      return ws === undefined
        ? null
        : { send: (raw) => ws.send(raw), close: (c, r) => ws.close(c, r) };
    },
    logger: args.logger,
  });

  const publish = async (request: Request): Promise<Response> => {
    const body = await readHubPublish(request);
    if (body === null) return new Response(null, { status: 400 });
    await hub.publish(body.topic, body.data);
    return new Response(null, { status: 204 });
  };

  const admit = (request: Request): Response => {
    const grants = decodeHubGrants(request.headers.get(HUB_GRANTS_HEADER));
    const ticket = request.headers.get(args.upgradeHeader) ?? '';
    if (grants === undefined || ticket.length === 0) {
      return new Response(null, { status: 400 });
    }
    pending.set(ticket, { connId: args.createId(), grants });
    return new Response(null, { status: 101 });
  };

  const namespace: HubNamespace = {
    idFromName: (name) => ({ name }),
    get: () => ({
      fetch: async (request) => {
        const isPublish =
          new URL(request.url).pathname === HUB_PUBLISH_PATH &&
          request.method === 'POST';
        if (!isPublish) return admit(request);
        return await (args.publishVia ?? publish)(request);
      },
    }),
  };

  return {
    namespace,
    publish,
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
