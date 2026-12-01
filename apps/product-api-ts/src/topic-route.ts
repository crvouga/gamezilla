import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import {
  allowsTopic,
  verifyPubSubToken,
} from '@libs/pubsub-server-ts/verify-topic-access';
import { PAYLOAD_MAX_BYTES } from '@pkgs/pubsub-root-shared-ts/payload';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';

/** Bound untrusted bodies before handing them to a topic object. */
async function payload(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (reader === undefined) return '';
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return text + decoder.decode();
      bytes += chunk.value.byteLength;
      if (bytes > PAYLOAD_MAX_BYTES) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** Tokens travel in headers, never in logged URLs. Only signed publishes are public. */
export async function forwardTopicRequest(
  request: Request,
  env: ApiWorkerEnv,
  now: () => number
): Promise<Response> {
  const url = new URL(request.url);
  const topic = url.searchParams.get('topic') ?? '';
  try {
    assertValidTopic(topic);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (env.TOPIC === undefined) return new Response(null, { status: 503 });
  const object = env.TOPIC.get(env.TOPIC.idFromName(topic));
  if (url.pathname === '/api/pubsub/connect') {
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    return object.fetch(request);
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const secret = env['EMQX_JWT_SECRET'];
  const header = request.headers.get('authorization') ?? '';
  if (typeof secret !== 'string' || !header.startsWith('Bearer '))
    return new Response(null, { status: 401 });
  try {
    const claims = await verifyPubSubToken({
      token: header.slice(7),
      secret,
      now,
    });
    if (!allowsTopic(claims, topic, 'publish'))
      return new Response(null, { status: 403 });
  } catch {
    return new Response(null, { status: 401 });
  }
  const body = await payload(request);
  if (body === null) return new Response(null, { status: 413 });
  return object.fetch(
    new Request('https://topic.internal/publish', { method: 'POST', body })
  );
}
