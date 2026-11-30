import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import {
  type HubSocket,
  PubSubHub,
} from '@pkgs/pubsub-websocket-server-ts/hub';
import { createMemoryHubStore } from '@pkgs/pubsub-websocket-server-ts/memory-hub-store';
import type {
  OpenSocket,
  SocketHandlers,
} from '@pkgs/pubsub-websocket-shared-ts/socket';
import {
  encodeFrame,
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
} from '@pkgs/pubsub-websocket-shared-ts/wire';

type Peer = {
  readonly url: URL;
  readonly handlers: SocketHandlers;
  readonly server: HubSocket;
  open: boolean;
};

export function loopbackHub(
  logger: Logger,
  options: { readonly answerPings?: boolean } = {}
) {
  const peers = new Map<string, Peer>();
  const hub = new PubSubHub({
    store: createMemoryHubStore(),
    socket: (connId) => peers.get(connId)?.server ?? null,
    logger,
  });
  const urls: string[] = [];
  let next = 0;

  const drop = (connId: string, peer: Peer): void => {
    if (!peer.open) return;
    peer.open = false;
    peers.delete(connId);
    void hub.close(connId);
  };

  const openSocket: OpenSocket = (url, handlers) => {
    urls.push(url);
    next += 1;
    const connId = `conn-${String(next)}`;
    const parsed = new URL(url);
    const peer: Peer = {
      url: parsed,
      handlers,
      open: true,
      server: {
        send: (raw) =>
          queueMicrotask(() => {
            if (peer.open) handlers.onMessage(raw);
          }),
        close: () => {
          drop(connId, peer);
          queueMicrotask(() => handlers.onClose());
        },
      },
    };
    peers.set(connId, peer);
    const raw = parsed.searchParams.get('grants');
    const grants: readonly Topic[] | null =
      raw === null ? null : raw.split(',').filter((t) => t.length > 0);
    queueMicrotask(() => {
      handlers.onOpen();
      void hub.open(connId, grants);
    });
    return {
      send: (frame) =>
        queueMicrotask(() => {
          if (!peer.open) return;
          if (frame === KEEPALIVE_PING) {
            if (options.answerPings ?? true) peer.server.send(KEEPALIVE_PONG);
            return;
          }
          void hub.message(connId, frame);
        }),
      close: () => drop(connId, peer),
    };
  };

  return {
    hub,
    openSocket,
    urls,
    connections: () => peers.size,
    disconnectAll: () => {
      for (const peer of [...peers.values()]) peer.server.close(1006, 'drop');
    },
    deliverMalformed: (topic: Topic) => {
      for (const peer of peers.values()) {
        peer.server.send(encodeFrame({ op: 'msg', topic, data: 'not-json{' }));
      }
    },
  };
}
