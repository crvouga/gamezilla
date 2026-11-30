import { expect, test } from 'bun:test';
import { mintPubSubToken } from '@libs/pubsub-server-ts/mint-pubsub-token';
import { TopicHub, type TopicSession } from '@libs/pubsub-server-ts/topic-hub';
import { verifyTopicAccess } from '@libs/pubsub-server-ts/verify-topic-access';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';

const START = 1_767_225_600_000;
const SECRET = 'topic-test-signing-secret';

function socket(access: TopicSession) {
  const messages: string[] = [];
  const closes: number[] = [];
  return {
    messages,
    closes,
    send: (message: string) => {
      messages.push(message);
    },
    close: (code: number) => {
      closes.push(code);
    },
    deserializeAttachment: () => access,
  };
}

test('topic grants require a valid signature, live credentials, and the exact topic', async () => {
  const { clock } = createHarnessClock({ startMs: START });
  const { token } = await mintPubSubToken({
    secret: SECRET,
    actorId: 'one',
    featureTopics: ['room:one'],
    now: clock.now,
  });
  const input = { token, secret: SECRET, now: clock.now };
  const access = await verifyTopicAccess({ ...input, topic: 'room:one' });
  expect(access.canPublish).toBe(true);
  expect(access.expiresAt).toBe(START + 900_000);
  for (const topic of ['room:two', 'room:+', 'room:#', 'user:two']) {
    await expect(verifyTopicAccess({ ...input, topic })).rejects.toThrow();
  }
  await expect(
    verifyTopicAccess({ ...input, topic: 'room:one', secret: 'other' })
  ).rejects.toThrow();
  clock.set(START + 900_000);
  await expect(
    verifyTopicAccess({ ...input, topic: 'room:one' })
  ).rejects.toThrow();
});

test('topic fanout survives a hub recreation and closes expired credentials before delivery', () => {
  const { clock } = createHarnessClock({ startMs: START });
  const first = socket({ expiresAt: START + 100, canPublish: true });
  const second = socket({ expiresAt: START + 200, canPublish: true });
  const sockets = () => [first, second];
  new TopicHub(sockets, clock.now).receive(first, '{"value":1}');
  expect(first.messages).toEqual(['{"value":1}']);
  expect(second.messages).toEqual(first.messages);
  const restored = new TopicHub(sockets, clock.now);
  clock.set(START + 100);
  restored.publish({ value: 2 });
  expect(first.messages).toHaveLength(1);
  expect(first.closes).toContain(1008);
  expect(second.messages.at(-1)).toBe('{"value":2}');
  expect(restored.nextExpiry()).toBe(START + 200);
});

test('a subscriber cannot publish without its own grant or send invalid frames', () => {
  const first = socket({ expiresAt: START + 100, canPublish: false });
  const second = socket({ expiresAt: START + 100, canPublish: true });
  const hub = new TopicHub(
    () => [first, second],
    () => START
  );
  hub.receive(first, '{}');
  expect(first.closes).toEqual([1008]);
  expect(second.messages).toEqual([]);
  hub.receive(second, 'invalid-json');
  expect(second.closes).toEqual([1007]);
  hub.receive(second, new ArrayBuffer(2));
  expect(second.closes.at(-1)).toBe(1009);
  hub.receive(second, 'x'.repeat(32_769));
  expect(second.closes.at(-1)).toBe(1009);
});
