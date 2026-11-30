// @io-wall-ok — Durable Object composition root: the live-update hub.

import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createHubDurableObjectClass } from '@pkgs/pubsub-websocket-server-ts/durable-object-hub';

/** Every live-update socket and every publish of this deployment meets here. */
export const PubSubHubDurableObject = createHubDurableObjectClass({
  createId: () => crypto.randomUUID(),
  logger: createLogger({ name: 'pubsub-hub', now: wallClock.now }),
});
