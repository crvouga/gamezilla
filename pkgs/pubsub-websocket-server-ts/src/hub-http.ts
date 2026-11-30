import { encodePayload } from '@pkgs/pubsub-root-shared-ts/payload';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';

/**
 * The hub's own HTTP surface, reached only through its namespace binding
 * (never from the internet): a WebSocket upgrade admits a socket the
 * gateway has already authorized, a `POST /publish` fans a message out.
 */
export const HUB_PUBLISH_PATH = '/publish';

/**
 * The topics the gateway admitted a connection with, JSON (`null`: every
 * topic, for a service connection). Only the gateway sets it: a value a
 * client sent is always replaced.
 */
export const HUB_GRANTS_HEADER = 'x-pubsub-grants';

/** The hub every connection and publish goes to. */
export const PUBSUB_HUB_NAME = 'hub';

export function encodeHubGrants(grants: readonly Topic[] | null): string {
  return JSON.stringify(grants);
}

/** The grants header, or undefined when it is missing or malformed. */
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
  } catch {
    // fall through
  }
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

/** The publish a request carries, or null when it is not a valid one. */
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
