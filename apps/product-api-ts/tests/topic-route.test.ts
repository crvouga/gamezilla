import { expect, test } from 'bun:test';
import { forwardTopicRequest } from '@apps/product-api-ts/topic-route';
import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import { createWorkerHttpPublisher } from '@libs/pubsub-server-ts/worker-http-publisher';

const NOW = 1_767_225_600_000;
const SECRET = 'realtime-test-secret';

function fixture() {
  const calls: { topic: string; body: string }[] = [];
  const env: ApiWorkerEnv = {
    EMQX_JWT_SECRET: SECRET,
    TOPIC: {
      idFromName: (topic) => ({ topic }),
      get: (id) => ({
        fetch: async (request) => {
          if (!('topic' in id) || typeof id.topic !== 'string')
            throw new Error('missing topic');
          calls.push({ topic: id.topic, body: await request.text() });
          return new Response(null, { status: 204 });
        },
      }),
    },
  };
  return { calls, env };
}

test('release publishing signs one topic and the Worker delivers through that topic binding', async () => {
  const f = fixture();
  const publicRequests: Request[] = [];
  const publisher = createWorkerHttpPublisher({
    origin: 'https://app.test',
    secret: SECRET,
    now: () => NOW,
    http: {
      fetch: async (url, init) => {
        const request = new Request(url, init);
        publicRequests.push(request);
        return forwardTopicRequest(request, f.env, () => NOW);
      },
    },
  });
  await publisher.publish('system:client_config', { changed: true });
  expect(f.calls).toEqual([
    { topic: 'system:client_config', body: '{"changed":true}' },
  ]);
  const request = publicRequests[0];
  if (request === undefined) throw new Error('missing signed request');
  const other = new URL(request.url);
  other.searchParams.set('topic', 'user:someone-else');
  expect(
    (
      await forwardTopicRequest(
        new Request(other, {
          method: 'POST',
          headers: request.headers,
          body: '{}',
        }),
        f.env,
        () => NOW
      )
    ).status
  ).toBe(403);
  expect(
    (
      await forwardTopicRequest(
        new Request(request.url, {
          method: 'POST',
          headers: request.headers,
          body: '{}',
        }),
        f.env,
        () => NOW + 60_000
      )
    ).status
  ).toBe(401);
  expect(
    (
      await forwardTopicRequest(
        new Request(request.url, {
          method: 'POST',
          headers: request.headers,
          body: 'x'.repeat(32_769),
        }),
        f.env,
        () => NOW
      )
    ).status
  ).toBe(413);
  expect(f.calls).toHaveLength(1);
});

test('public upgrades cannot turn into unsigned internal publishes', async () => {
  const f = fixture();
  for (const path of ['connect', 'publish']) {
    const result = await forwardTopicRequest(
      new Request(`https://app.test/api/pubsub/${path}?topic=user:one`, {
        method: 'POST',
        body: '{}',
      }),
      f.env,
      () => NOW
    );
    expect(result.status).toBe(path === 'connect' ? 405 : 401);
  }
  expect(f.calls).toEqual([]);
});
