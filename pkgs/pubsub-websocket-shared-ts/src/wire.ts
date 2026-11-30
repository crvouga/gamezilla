import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

/**
 * The frames a pub/sub WebSocket carries, as JSON text. A payload travels
 * as the string `encodePayload` made of it, so the hub forwards it without
 * ever parsing it.
 */
export type ClientFrame =
  | { readonly op: 'sub'; readonly topic: Topic }
  | { readonly op: 'unsub'; readonly topic: Topic }
  | { readonly op: 'pub'; readonly topic: Topic; readonly data: string };

export type HubFrame =
  /** First frame on every connection: what it may hear (null: everything). */
  | { readonly op: 'grants'; readonly topics: readonly Topic[] | null }
  | { readonly op: 'suback'; readonly topic: Topic }
  | { readonly op: 'refused'; readonly topic: Topic }
  | { readonly op: 'msg'; readonly topic: Topic; readonly data: string };

/**
 * Keepalive. The hub answers without waking (a hibernating Durable Object
 * replies to it from the runtime), so a quiet connection costs nothing.
 */
export const KEEPALIVE_PING = 'ping';
export const KEEPALIVE_PONG = 'pong';

export function encodeFrame(frame: ClientFrame | HubFrame): string {
  return JSON.stringify(frame);
}

function record(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isTopicList(value: unknown): value is readonly Topic[] {
  return (
    Array.isArray(value) && value.every((topic) => typeof topic === 'string')
  );
}

/** A frame a client sent, or null when it is not one. */
export function parseClientFrame(raw: string): ClientFrame | null {
  const frame = record(raw);
  if (frame === null || typeof frame['topic'] !== 'string') return null;
  const topic = frame['topic'];
  if (frame['op'] === 'sub' || frame['op'] === 'unsub') {
    return { op: frame['op'], topic };
  }
  if (frame['op'] === 'pub' && typeof frame['data'] === 'string') {
    return { op: 'pub', topic, data: frame['data'] };
  }
  return null;
}

/** A frame the hub sent, or null when it is not one. */
export function parseHubFrame(raw: string): HubFrame | null {
  const frame = record(raw);
  if (frame === null) return null;
  if (frame['op'] === 'grants') {
    const topics = frame['topics'];
    if (topics === null) return { op: 'grants', topics: null };
    return isTopicList(topics) ? { op: 'grants', topics } : null;
  }
  if (typeof frame['topic'] !== 'string') return null;
  const topic = frame['topic'];
  if (frame['op'] === 'suback' || frame['op'] === 'refused') {
    return { op: frame['op'], topic };
  }
  if (frame['op'] === 'msg' && typeof frame['data'] === 'string') {
    return { op: 'msg', topic, data: frame['data'] };
  }
  return null;
}
