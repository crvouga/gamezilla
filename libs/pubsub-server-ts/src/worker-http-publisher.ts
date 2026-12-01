import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { encodePayload } from '@pkgs/pubsub-root-shared-ts/payload';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { PubSubNotSupportedError } from '@pkgs/pubsub-root-shared-ts/pubsub-not-supported-error';
import { PubSubPublishError } from '@pkgs/pubsub-root-shared-ts/pubsub-publish-error';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';
import { SignJWT } from 'jose';

/** Release data steps publish through the same Worker as the application. */
export function createWorkerHttpPublisher(input: {
  readonly origin: string;
  readonly secret: string;
  readonly now: () => number;
  readonly http: HttpClient;
}): PubSub {
  let closed = false;
  return {
    async publish(topic, data) {
      if (closed) throw new PubSubClosedError();
      assertValidTopic(topic);
      const body = encodePayload(data);
      const now = Math.floor(input.now() / 1000);
      const token = await new SignJWT({
        acl: [{ permission: 'allow', action: 'publish', topic }],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject('release-data')
        .setIssuedAt(now)
        .setExpirationTime(now + 60)
        .sign(new TextEncoder().encode(input.secret));
      const url = new URL('/api/pubsub/publish', input.origin);
      url.searchParams.set('topic', topic);
      const response = await input.http.fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body,
      });
      if (!response.ok)
        throw new PubSubPublishError(
          'Realtime publish failed',
          response.status
        );
      await response.body?.cancel();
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
