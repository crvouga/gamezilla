import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';

let current: PubSub | undefined;

export function setServerPubSub(pubsub: PubSub | undefined): void {
  current = pubsub;
}

export function serverPubSub(): PubSub | undefined {
  return current;
}
