import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { PubSubNotSupportedError } from '@pkgs/pubsub-root-shared-ts/pubsub-not-supported-error';
import { PubSubPublishError } from '@pkgs/pubsub-root-shared-ts/pubsub-publish-error';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { hubPublishRequest, PUBSUB_HUB_NAME } from './hub-http';

/** The part of a Durable Object namespace binding the publisher uses. */
export type HubNamespace = {
  idFromName(name: string): object;
  get(id: object): { fetch: (request: Request) => Promise<Response> };
};

/**
 * Publish-only pub/sub for a server: each publish is one call to the hub,
 * resolved once the hub has handed the message to its subscribers.
 */
export function createHubPublisher(namespace: HubNamespace): PubSub {
  let closed = false;
  const hub = () => namespace.get(namespace.idFromName(PUBSUB_HUB_NAME));
  return {
    async publish(topic: Topic, data: unknown): Promise<void> {
      if (closed) throw new PubSubClosedError();
      const request = hubPublishRequest(topic, data);
      let response: Response;
      try {
        response = await hub().fetch(request);
      } catch (error) {
        throw new PubSubPublishError(
          `Publish error: hub unreachable (${String(error)})`
        );
      }
      await response.body?.cancel();
      if (!response.ok) {
        throw new PubSubPublishError(
          `Publish error: hub answered ${String(response.status)}`,
          response.status
        );
      }
    },
    subscribe(): () => void {
      if (closed) throw new PubSubClosedError();
      throw new PubSubNotSupportedError(
        'createHubPublisher does not support subscribe'
      );
    },
    status(): PubSubStatus {
      return closed ? 'down' : 'connected';
    },
    onStatus: () => () => undefined,
    close(): void {
      closed = true;
    },
  };
}
