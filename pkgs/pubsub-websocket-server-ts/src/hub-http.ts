import { encodePayload } from '@pkgs/pubsub-root-shared-ts/payload';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';

export const HUB_PUBLISH_PATH = '/publish';

export const HUB_GRANTS_HEADER = 'x-pubsub-grants';

export const PUBSUB_HUB_NAME = 'hub';

export function encodeHubGrants(grants: readonly Topic[] | null): string {
  return JSON.stringify(grants);
}

export function decodeHubGrants(
  raw: string | null
): readonly Topic[] | null | undefined {
  if (raw === null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null) return null;
    if (Array.isArray(value) && value.every((t) => typeof t === 'string')) {
      return value;
    }
  } catch {}
  return undefined;
}

export type HubPublishBody = { readonly topic: Topic; readonly data: string };

export function hubPublishRequest(topic: Topic, data: unknown): Request {
  assertValidTopic(topic);
  const body: HubPublishBody = { topic, data: encodePayload(data) };
  return new Request(`https://pubsub-hub${HUB_PUBLISH_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function readHubPublish(
  request: Request
): Promise<HubPublishBody | null> {
  try {
    const body = (await request.json()) as Partial<HubPublishBody>;
    if (typeof body.topic !== 'string' || typeof body.data !== 'string')
      return null;
    assertValidTopic(body.topic);
    return { topic: body.topic, data: body.data };
  } catch {
    return null;
  }
}
