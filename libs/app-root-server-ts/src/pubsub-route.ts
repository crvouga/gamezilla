import { resolveSessionReplayAuth } from '@libs/app-root-shared-ts/query-auth';
import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import { ANON_ID_HEADER } from '@libs/auth-shared-ts/session-middleware';
import { pubsubTopicsForActor } from '@libs/pubsub-server-ts/actor-topics';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { ComposedSubServers } from '@libs/sub-shared-ts/compose-server';
import {
  encodeHubGrants,
  HUB_GRANTS_HEADER,
  PUBSUB_HUB_NAME,
} from '@pkgs/pubsub-websocket-server-ts/hub-http';
import { isAuthErrorBody } from '@pkgs/sync-engine-server-ts/auth-error';
import { Hono } from 'hono';

/** Answered by the hub to show the publish path works; nobody is granted it. */
export const PUBSUB_HEALTH_TOPIC = 'health-ping';

/**
 * Browsers cannot set headers on a WebSocket, so the session bearer and the
 * install id also arrive as `?token=` / `?anonId=`; they are read exactly as
 * the sync routes read the headers.
 */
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

/**
 * `GET /api/pubsub` — the live-update WebSocket.
 *
 * The session is resolved as for sync (an unknown or expired one is `401`),
 * and the topics the person may hear are decided now, from the stored rows:
 * their own, the runtime config, and whatever the composed subs grant
 * (`pubsubTopics`, which decide permission-gated topics through
 * `@libs/permissions`). The upgrade then goes to the pub/sub hub Durable
 * Object with those grants in a header only this gateway sets. A plain
 * `GET` answers `426` once the session is good, without connecting.
 *
 * `GET /api/pubsub/health` publishes on a topic nobody is granted, to show
 * that this deployment can pass messages on.
 */
export function createPubSubApp(servers: ComposedSubServers) {
  return new Hono<ApiHonoEnv>()
    .get('/pubsub/health', async (c) => {
      const pubsub = serverPubSub();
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
      // Hosts that serve the app without Worker bindings have no `c.env`.
      const hub = (c.env as ApiHonoEnv['Bindings'] | undefined)?.PUBSUB_HUB;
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
      // `new Request(original, init)` keeps the upgrade; see the room gateway.
      return hub
        .get(hub.idFromName(PUBSUB_HUB_NAME))
        .fetch(new Request(c.req.raw, { headers }));
    });
}
