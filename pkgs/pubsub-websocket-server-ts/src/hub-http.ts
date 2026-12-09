import { encodePayload } from '@pkgs/pubsub-root-shared-ts/payload';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';

export const HUB_PUBLISH_PATH = '/publish';
export const HUB_PUBLISH_BATCH_PATH = '/publish-batch';

export const HUB_GRANTS_HEADER = 'x-pubsub-grants';

export const PUBSUB_HUB_NAME = 'hub';

export function encodeHubGrants(grants: readonly Topic[] | null): string {
  return JSON.stringify(grants);
}

export function decodeHubGrants(
  raw: string | null
): readonly Topic[] | null | undefined {
  if (raw === null) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (value === null) return null;
  if (Array.isArray(value) && value.every((t) => typeof t === 'string')) {
    return value;
  }
  return undefined;
}

export type HubPublishBody = { readonly topic: Topic; readonly data: string };

type RawPublishBody = { readonly topic: string; readonly data: string };

function isRawPublishBody(value: unknown): value is RawPublishBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    'topic' in value &&
    'data' in value &&
    typeof value.topic === 'string' &&
    typeof value.data === 'string'
  );
}

export function hubPublishRequest(topic: Topic, data: unknown): Request {
  assertValidTopic(topic);
  const body: HubPublishBody = { topic, data: encodePayload(data) };
  return new Request(`https://pubsub-hub${HUB_PUBLISH_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function hubPublishBatchRequest(
  messages: readonly { readonly topic: Topic; readonly data: unknown }[]
): Request {
  const body: HubPublishBody[] = messages.map((message) => {
    assertValidTopic(message.topic);
    return { topic: message.topic, data: encodePayload(message.data) };
  });
  return new Request(`https://pubsub-hub${HUB_PUBLISH_BATCH_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: body }),
  });
}

export async function readHubPublishBatch(
  request: Request
): Promise<readonly HubPublishBody[] | null> {
  try {
    const body: unknown = await request.json();
    if (
      typeof body !== 'object' ||
      body === null ||
      !('messages' in body) ||
      !Array.isArray(body.messages)
    ) {
      return null;
    }
    const items: HubPublishBody[] = [];
    for (const item of body.messages) {
      if (!isRawPublishBody(item)) return null;
      assertValidTopic(item.topic);
      items.push({ topic: item.topic, data: item.data });
    }
    return items;
  } catch {
    return null;
  }
}

export async function readHubPublish(
  request: Request
): Promise<HubPublishBody | null> {
  try {
    const body: unknown = await request.json();
    if (!isRawPublishBody(body)) return null;
    assertValidTopic(body.topic);
    return { topic: body.topic, data: body.data };
  } catch {
    return null;
  }
}
