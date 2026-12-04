import type { EndpointId } from '@pkgs/harness-root-shared-ts/network-state';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SyncNetwork } from './network';
import { isWireRecord } from './wire-record';

export type PeerHandler = (data: unknown) => void;

export type PubSubPeer = {
  readonly endpointId: EndpointId;
  readonly handlers: Map<Topic, Set<PeerHandler>>;
  readonly interestedTopics: Set<Topic>;
  status: PubSubStatus;
  readonly statusListeners: Set<(s: PubSubStatus) => void>;
  closed: boolean;
};

type DeliverWire = {
  readonly kind: 'pubsub-deliver';
  readonly topic: Topic;
  readonly data: unknown;
};

type PubWire = {
  readonly kind: 'pubsub';
  readonly topic: Topic;
  readonly data: unknown;
  readonly source: EndpointId;
};

function isDeliverWire(value: unknown): value is DeliverWire {
  return (
    isWireRecord(value) &&
    value['kind'] === 'pubsub-deliver' &&
    typeof value['topic'] === 'string'
  );
}

export type CreatePeerPubSubArgs = {
  readonly network: SyncNetwork;
  readonly brokerId: EndpointId;
  readonly clientEndpointId: EndpointId;
  readonly peers: Map<EndpointId, PubSubPeer>;
  readonly onClose?: (topics: readonly Topic[]) => void;
  readonly onSubscribe?: (topic: Topic) => void;
};

function handlersFor(peer: PubSubPeer, topic: Topic): Set<PeerHandler> {
  const existing = peer.handlers.get(topic);
  if (existing !== undefined) return existing;
  const created = new Set<PeerHandler>();
  peer.handlers.set(topic, created);
  return created;
}

function registerPeerDelivery(
  args: CreatePeerPubSubArgs,
  peer: PubSubPeer
): void {
  args.network.register(args.clientEndpointId, (payload) => {
    if (!isDeliverWire(payload)) return;
    const set = peer.handlers.get(payload.topic);
    if (set === undefined) return;
    for (const h of [...set]) h(payload.data);
  });
}

function closePeer(
  args: CreatePeerPubSubArgs,
  peer: PubSubPeer,
  interestedTopics: Set<Topic>
): void {
  const topics = [...interestedTopics];
  interestedTopics.clear();
  peer.closed = true;
  peer.handlers.clear();
  args.peers.delete(args.clientEndpointId);
  args.network.unregister(args.clientEndpointId);
  peer.status = 'down';
  for (const l of [...peer.statusListeners]) l('down');
  peer.statusListeners.clear();
  args.onClose?.(topics);
}

export function createPeerPubSub(args: CreatePeerPubSubArgs): PubSub {
  const interestedTopics = new Set<Topic>();
  const peer: PubSubPeer = {
    endpointId: args.clientEndpointId,
    handlers: new Map(),
    interestedTopics,
    status: 'connected',
    statusListeners: new Set(),
    closed: false,
  };
  args.peers.set(args.clientEndpointId, peer);
  registerPeerDelivery(args, peer);

  const assertOpen = (): void => {
    if (peer.closed) throw new PubSubClosedError();
  };

  return {
    async publish(topic, data) {
      assertOpen();
      assertValidTopic(topic);
      args.network.send(args.clientEndpointId, args.brokerId, {
        kind: 'pubsub',
        topic,
        data,
        source: args.clientEndpointId,
      } satisfies PubWire);
    },
    subscribe(topic, handler) {
      assertOpen();
      assertValidTopic(topic);
      interestedTopics.add(topic);
      const set = handlersFor(peer, topic);
      set.add(handler);
      args.onSubscribe?.(topic);
      return () => {
        set.delete(handler);
        if (set.size === 0) peer.handlers.delete(topic);
      };
    },
    status: () => peer.status,
    onStatus(listener) {
      peer.statusListeners.add(listener);
      return () => {
        peer.statusListeners.delete(listener);
      };
    },
    close() {
      if (peer.closed) return;
      closePeer(args, peer, interestedTopics);
    },
  };
}
