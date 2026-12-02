import { expect, test } from 'bun:test';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { publishPushMessages } from '@pkgs/sync-engine-server-ts/notify-channels';

// regression: push-publish-outlives-request
test('push publication retains request ownership until the publisher completes', async () => {
  let accept: () => void = () => undefined;
  const accepted = new Promise<void>((resolve) => {
    accept = resolve;
  });
  const pubsub: PubSub = {
    publish: async () => accepted,
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
  let released = false;
  const request = Promise.resolve(
    publishPushMessages({
      pubsub,
      pushSeqs: new Map([['user:peer', '6']]),
    })
  ).then(() => {
    released = true;
  });
  await Promise.resolve();
  expect(released).toBe(false);
  accept();
  await request;
  expect(released).toBe(true);
});
