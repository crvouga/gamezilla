import { expect, test } from 'bun:test';
import { pubsubTopicsForActor } from '@libs/pubsub-server-ts/actor-topics';

// regression: one-refused-room-ends-realtime
test('an actor hears their own rows, the runtime config and what the subs granted', () => {
  expect(pubsubTopicsForActor('actor1', ['room:space_a'])).toEqual([
    'user:actor1',
    'system:client_config',
    'room:space_a',
  ]);
});
