import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';

export type PubSubContractEnv = {
  make: () => Promise<PubSub>;
  makePublishOnly?: () => Promise<PubSub>;
  disruptTransport?: (p: PubSub) => Promise<void>;
  injectMalformedInbound?: (subscriber: PubSub, topic: string) => Promise<void>;
  clock: Clock;
  timers: Timers;
  teardown: () => Promise<void>;
};

export type PubSubContractFactory = () => Promise<PubSubContractEnv>;

export type PubSubContractOptions = {
  readonly supportsDisruptTransport: boolean;
};
