import { expect, test } from 'bun:test';
import { workerWallPorts } from '@apps/synthetic-population-worker-ts/wall-io';
import { runtimeBackend } from './runtime-backend';
import { pollUntil } from './runtime-poll';
import { runtimePubSub } from './runtime-pubsub';

// regression: synthetic-backend-disposes-before-http
test('backend cleanup drains an admitted request before disposing its harness', async () => {
  const backend = await runtimeBackend(0);
  const body = new TransformStream<Uint8Array, Uint8Array>();
  const writer = body.writable.getWriter();
  const encode = new TextEncoder();
  const response = backend.wall
    .http(`${backend.origin}/api/mutations`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sync-protocol': '4',
        'x-anon-id': backend.wall.createId(),
      },
      body: body.readable,
    })
    .then(
      (value) => value,
      (error: unknown) => error
    );
  try {
    await writer.write(encode.encode('{"mutations":'));
    await pollUntil(
      backend.wall,
      { timeoutMs: 5_000, intervalMs: 1 },
      async () => (backend.requests.length > 0 ? true : undefined)
    );
    expect(backend.requests.map((request) => request.path)).toContain(
      '/api/mutations'
    );
    const closing = backend.close();
    await writer.write(encode.encode('[]}'));
    await writer.close();
    const result = await response;
    if (!(result instanceof Response))
      throw new Error('The admitted request did not produce a response');
    expect(result.status).toBeLessThan(500);
    await closing;
  } finally {
    await writer.abort().catch(() => undefined);
    await backend.close();
  }
}, 30_000);

// regression: synthetic-backend-disposes-before-http
test('live-update cleanup waits for an admitted invalidation to finish', async () => {
  const wall = workerWallPorts();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const messaging = runtimePubSub(wall, {
    beforePublish: async () => {
      started.resolve();
      await release.promise;
    },
  });
  try {
    const publish = messaging.events.publish('test:topic', { accepted: true });
    await started.promise;
    const closing = messaging.close();
    release.resolve();
    await publish;
    await closing;
  } finally {
    release.resolve();
    await messaging.close();
  }
});
