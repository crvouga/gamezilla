import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import type { TopicSession } from './topic-hub';

const claims = z.object({
  sub: z.string().min(1),
  exp: z.number().finite(),
  acl: z.array(
    z.object({
      permission: z.enum(['allow', 'deny']),
      action: z.enum(['publish', 'subscribe', 'all']),
      topic: z.string(),
    })
  ),
});

type TopicClaims = z.infer<typeof claims>;

export async function verifyPubSubToken(input: {
  readonly token: string;
  readonly secret: string;
  readonly now: () => number;
}): Promise<TopicClaims> {
  const verified = await jwtVerify(
    input.token,
    new TextEncoder().encode(input.secret),
    {
      algorithms: ['HS256'],
      currentDate: new Date(input.now()),
    }
  );
  return claims.parse(verified.payload);
}

export function allowsTopic(
  payload: TopicClaims,
  topic: string,
  action: 'publish' | 'subscribe'
): boolean {
  const rules = payload.acl.filter(
    (rule) =>
      rule.topic === topic && (rule.action === action || rule.action === 'all')
  );
  return (
    rules.some((rule) => rule.permission === 'allow') &&
    !rules.some((rule) => rule.permission === 'deny')
  );
}

/** The same permission-derived exact-topic grants the API already mints. */
export async function verifyTopicAccess(input: {
  readonly token: string;
  readonly topic: string;
  readonly secret: string;
  readonly now: () => number;
}): Promise<TopicSession> {
  assertValidTopic(input.topic);
  const payload = await verifyPubSubToken(input);
  const allows = (action: 'publish' | 'subscribe') =>
    allowsTopic(payload, input.topic, action);
  if (!allows('subscribe'))
    throw new Error('This session cannot subscribe to this topic');
  return { expiresAt: payload.exp * 1000, canPublish: allows('publish') };
}
