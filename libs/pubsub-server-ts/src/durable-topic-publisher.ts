import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { encodePayload } from '@pkgs/pubsub-root-shared-ts/payload';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { PubSubNotSupportedError } from '@pkgs/pubsub-root-shared-ts/pubsub-not-supported-error';
import { PubSubPublishError } from '@pkgs/pubsub-root-shared-ts/pubsub-publish-error';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';

export type TopicNamespace = {
  readonly idFromName: (name: string) => object;
  readonly get: (id: object) => {
    readonly fetch: (request: Request) => Promise<Response>;
  };
};

/** Internal binding calls never expose an unauthenticated HTTP publish endpoint. */
export function createDurableTopicPublisher(namespace: TopicNamespace): PubSub {
  let closed = false;
  return {
    async publish(topic, data) {
      if (closed) throw new PubSubClosedError();
      assertValidTopic(topic);
      const response = await namespace.get(namespace.idFromName(topic)).fetch(
        new Request('https://topic.internal/publish', {
          method: 'POST',
          body: encodePayload(data),
        })
      );
      if (!response.ok)
        throw new PubSubPublishError(
          `Realtime publish failed (${String(response.status)})`
        );
    },
    subscribe() {
      throw new PubSubNotSupportedError();
    },
    status: () => (closed ? 'down' : 'connected'),
    onStatus: () => () => undefined,
    close() {
      closed = true;
    },
  };
}
