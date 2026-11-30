import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';

let current: PubSub | undefined;

/**
 * The server's invalidation publisher, set once by the composition root
 * (`createServer(env)` from `ServerEnv.events`): the pub/sub hub's Durable
 * Object binding in a Worker, the localhost stack's hub on its API nodes,
 * a harness's in-memory bus. Unset, nothing is published and subscribers
 * repair on their next read.
 */
export function setServerPubSub(pubsub: PubSub | undefined): void {
  current = pubsub;
}

export function serverPubSub(): PubSub | undefined {
  return current;
}
