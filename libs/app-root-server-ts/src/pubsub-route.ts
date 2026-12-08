import { resolveSessionReplayAuth } from '@libs/app-root-shared-ts/query-auth';
import {
  apiRequestAsyncLocalStorage,
  requireRequestStore,
} from '@libs/app-root-shared-ts/request-scope';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import { ANON_ID_HEADER } from '@libs/auth-shared-ts/session-middleware';
import { pubsubTopicsForActor } from '@libs/pubsub-server-ts/actor-topics';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { ComposedSubServers } from '@libs/sub-shared-ts/compose-server';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import {
  encodeHubGrants,
  HUB_GRANTS_HEADER,
  PUBSUB_HUB_NAME,
} from '@pkgs/pubsub-websocket-server-ts/hub-http';
import { isAuthErrorBody } from '@pkgs/sync-engine-server-ts/auth-error';
import { Hono } from 'hono';

export const PUBSUB_HEALTH_TOPIC = 'health-ping';

function sessionRequest(request: Request): Request {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  const token = url.searchParams.get('token')?.trim() ?? '';
  const anonId = url.searchParams.get('anonId')?.trim() ?? '';
  if (token.length > 0) headers.set('Authorization', `Bearer ${token}`);
  if (anonId.length > 0) headers.set(ANON_ID_HEADER, anonId);
  return new Request(url, { headers });
}

function isWebSocketUpgrade(request: Request): boolean {
  return request.headers.get('upgrade')?.toLowerCase() === 'websocket';
}

export function createPubSubApp(
  servers: ComposedSubServers,
  explicitPubSub?: PubSub
) {
  return new Hono<ApiHonoEnv>()
    .get('/pubsub/health', async (c) => {
      const pubsub =
        explicitPubSub ??
        apiRequestAsyncLocalStorage.getStore()?.pubsub ??
        serverPubSub();
      if (pubsub === undefined) return c.json({ error: 'unavailable' }, 503);
      try {
        await pubsub.publish(PUBSUB_HEALTH_TOPIC, { ok: true });
      } catch {
        return c.json({ error: 'unavailable' }, 503);
      }
      return c.body(null, 204);
    })
    .get('/pubsub', async (c) => {
      const auth = await resolveSessionReplayAuth(sessionRequest(c.req.raw));
      if (isAuthErrorBody(auth)) return c.json(auth, 401);
      if (!isWebSocketUpgrade(c.req.raw)) {
        return c.json({ error: 'upgrade_required' }, 426);
      }
      const hub = c.env?.PUBSUB_HUB;
      if (hub === undefined) return c.json({ error: 'unavailable' }, 503);
      const store = requireRequestStore();
      const featureTopics = await servers.pubsubTopics({
        actorId: auth.actorId,
        deviceId: auth.deviceId,
        accountId: auth.accountId,
        db: store.sqlClient,
        nowMs: store.clock.now(),
      });
      const headers = new Headers(c.req.raw.headers);
      headers.set(
        HUB_GRANTS_HEADER,
        encodeHubGrants(pubsubTopicsForActor(auth.actorId, featureTopics))
      );
      return hub
        .get(hub.idFromName(PUBSUB_HUB_NAME))
        .fetch(new Request(c.req.raw, { headers }));
    });
}
