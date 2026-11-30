import type { workerWallPorts } from '@apps/synthetic-population-worker-ts/wall-io';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import {
  createHubHost,
  type HubSocketData,
} from '@pkgs/pubsub-websocket-server-ts/hub-host';
import { createHubPublisher } from '@pkgs/pubsub-websocket-server-ts/hub-publisher';

/** Correlates the hub binding's 101 with the upgrade the listener finishes. */
export const PUBSUB_UPGRADE_HEADER = 'x-harness-pubsub-upgrade';

export type PubSubSocket = { readonly pubsub: HubSocketData };

/**
 * Isolated realms and the API share the production live-update wire: realm
 * devices open the real WebSocket client on the API's `/api/pubsub`, the
 * real gateway admits them, and the API publishes to the same hub.
 * `beforePublish` holds a publish where a test needs it in flight.
 */
export function runtimePubSub(
  wall: Pick<ReturnType<typeof workerWallPorts>, 'createId'>,
  options: { readonly beforePublish?: () => Promise<void> } = {}
) {
  const host = createHubHost({
    createId: wall.createId,
    logger: createNoopLogger(),
    upgradeHeader: PUBSUB_UPGRADE_HEADER,
  });
  const publisher = createHubPublisher(host.namespace);
  const pending = new Set<Promise<void>>();
  const publish = async (
    ...args: Parameters<typeof publisher.publish>
  ): Promise<void> => {
    await options.beforePublish?.();
    await publisher.publish(...args);
  };
  return {
    host,
    events: {
      ...publisher,
      async publish(...args: Parameters<typeof publisher.publish>) {
        const work = publish(...args);
        pending.add(work);
        try {
          await work;
        } finally {
          pending.delete(work);
        }
      },
    },
    async close() {
      while (pending.size > 0) await Promise.allSettled([...pending]);
      publisher.close();
    },
  };
}
