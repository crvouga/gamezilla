import type { EndpointId } from '@pkgs/harness-root-shared-ts/network-state';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SyncNetwork } from './network';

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
  if (typeof value !== 'object' || value === null) return false;
  return (
    'kind' in value &&
    value.kind === 'pubsub-deliver' &&
    'topic' in value &&
    typeof value.topic === 'string'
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

function registerPeer(args: CreatePeerPubSubArgs, peer: PubSubPeer): void {
  args.peers.set(args.clientEndpointId, peer);
  args.network.register(args.clientEndpointId, (payload) => {
    if (!isDeliverWire(payload)) return;
    const set = peer.handlers.get(payload.topic);
    if (set === undefined) return;
    for (const h of [...set]) h(payload.data);
  });
}

function subscribeOnPeer(
  args: CreatePeerPubSubArgs,
  peer: PubSubPeer,
  topic: Topic,
  handler: PeerHandler
): () => void {
  peer.interestedTopics.add(topic);
  let set = peer.handlers.get(topic);
  if (set === undefined) {
    set = new Set();
    peer.handlers.set(topic, set);
  }
  set.add(handler);
  args.onSubscribe?.(topic);
  return () => {
    set.delete(handler);
    if (set.size === 0) peer.handlers.delete(topic);
  };
}

function closePeer(args: CreatePeerPubSubArgs, peer: PubSubPeer): void {
  if (peer.closed) return;
  const topics = [...peer.interestedTopics];
  peer.interestedTopics.clear();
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
  const peer: PubSubPeer = {
    endpointId: args.clientEndpointId,
    handlers: new Map(),
    interestedTopics: new Set(),
    status: 'connected',
    statusListeners: new Set(),
    closed: false,
  };
  registerPeer(args, peer);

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
      return subscribeOnPeer(args, peer, topic, handler);
    },
    status: () => peer.status,
    onStatus(listener) {
      peer.statusListeners.add(listener);
      return () => {
        peer.statusListeners.delete(listener);
      };
    },
    close() {
      closePeer(args, peer);
    },
  };
}
