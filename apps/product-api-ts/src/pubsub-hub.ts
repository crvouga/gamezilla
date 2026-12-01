// @io-wall-ok random

import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createHubDurableObjectClass } from '@pkgs/pubsub-websocket-server-ts/durable-object-hub';

export const PubSubHubDurableObject = createHubDurableObjectClass({
  createId: () => crypto.randomUUID(),
  logger: createLogger({ name: 'pubsub-hub', now: wallClock.now }),
});
