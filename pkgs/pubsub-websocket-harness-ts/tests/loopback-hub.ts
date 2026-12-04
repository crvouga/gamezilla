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

function grantsOf(url: URL): readonly Topic[] | null {
  const raw = url.searchParams.get('grants');
  return raw === null ? null : raw.split(',').filter((t) => t.length > 0);
}

function createPeer(
  connId: string,
  url: string,
  handlers: SocketHandlers,
  drop: (connId: string, peer: Peer) => void
): Peer {
  const peer: Peer = {
    url: new URL(url),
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
  return peer;
}

type Link = {
  readonly hub: PubSubHub;
  readonly answerPings: boolean;
  readonly drop: (connId: string, peer: Peer) => void;
};

function clientSocket(
  connId: string,
  peer: Peer,
  link: Link
): ReturnType<OpenSocket> {
  return {
    send: (frame) =>
      queueMicrotask(() => {
        if (!peer.open) return;
        if (frame === KEEPALIVE_PING) {
          if (link.answerPings) peer.server.send(KEEPALIVE_PONG);
          return;
        }
        void link.hub.message(connId, frame);
      }),
    close: () => link.drop(connId, peer),
  };
}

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
  const answerPings = options.answerPings ?? true;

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
    const peer = createPeer(connId, url, handlers, drop);
    peers.set(connId, peer);
    const grants = grantsOf(peer.url);
    queueMicrotask(() => {
      handlers.onOpen();
      void hub.open(connId, grants);
    });
    return clientSocket(connId, peer, { hub, answerPings, drop });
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
