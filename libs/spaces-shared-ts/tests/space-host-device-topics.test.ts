import { expect, test } from 'bun:test';
import { SPACES_TOPIC_MAP } from '@libs/spaces-shared-ts/topic-map';

const ctx = {
  actorId: 'bob',
  deviceId: 'bobs-phone',
  accountId: 'bob',
  isAnon: false,
};

// regression: space-wake-topic-keyed-by-device
test('a space Bob hosts from his phone wakes his own topic and the room, not one named after the phone', async () => {
  // The row as hosting writes it: `host_id` holds the hosting device.
  const row = {
    id: 'Trip',
    host_id: ctx.deviceId,
    host_member_id: 'bob',
    host_account_id: 'bob',
    ended_at: null,
  };
  const topics = await SPACES_TOPIC_MAP.spaces.topics(row, ctx, undefined);
  expect([...topics].sort()).toEqual(['room:Trip', 'user:bob']);
});
