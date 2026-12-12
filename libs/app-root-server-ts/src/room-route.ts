import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import { ANON_ID_HEADER } from '@libs/auth-shared-ts/session-middleware';
import {
  matchRoomAdmits,
  spaceRoomAdmits,
} from '@libs/permissions-shared-ts/space-roles';
import type { ComposedSubServers } from '@libs/sub-shared-ts/compose-server';
import { injectRequestHeaders } from '@pkgs/observability-root-server-ts/worker-worker';
import { isUuid } from '@pkgs/uuid-shared-ts/uuid';
import type { Context } from 'hono';
import { Hono } from 'hono';

export const ROOM_ACTOR_ID_HEADER = 'x-actor-id';

export const ROOM_ACTOR_CLIENT_ID_HEADER = 'x-actor-client-id';

export const ROOM_ACTOR_GRANTS_HEADER = 'x-actor-grants';

const SPACE_ROOM_PREFIX = 'space:';

const MATCH_ROOM_PREFIX = 'chess-match:';

const REMATCH_GAME_PREFIX = 'rematch:';

// Space ids and match game ids are 36-character UUIDs. A rematch id is
// `rematch:` plus the previous id, so `chess-match:rematch:<uuid>` is 56
// characters and each further rematch adds 8. 256 admits that chain.
// Fixture topics such as `space:the-space` are shorter. No id charset.
const ROOM_TOPIC_MAX_LENGTH = 256;

type RoomActor = {
  readonly memberId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
};

export function createRoomApp(roomGrants: ComposedSubServers['roomGrants']) {
  return new Hono<ApiHonoEnv>().get('/room', async (c) => {
    const topic =
      new URL(c.req.raw.url).searchParams.get('topic')?.trim() ?? '';
    if (topic.length === 0) {
      return c.json({ error: 'missing topic query parameter' }, 400);
    }
    const unknown = roomTopicRefusal(topic);
    if (unknown !== null) return c.json({ error: unknown }, 403);

    if (!isWebSocketUpgrade(c.req.raw))
      return await answerAdmission(c, roomGrants, topic);

    const ns = c.env?.ROOM;
    if (ns === undefined || ns === null) {
      return c.json({ error: 'ROOM binding not configured' }, 503);
    }

    const actor = await resolveRoomActor(c);
    const grants = (await decideRoomGrants(roomGrants, { topic, actor })) ?? [];
    const refusal = roomRefusal(topic, grants);
    if (refusal !== null) return c.json({ error: refusal }, 403);
    const clientId = parseClientId(c.req.raw);
    const stub = ns.get(ns.idFromName(topic));
    const headers = new Headers(c.req.raw.headers);
    injectRequestHeaders(headers);
    headers.set(ROOM_ACTOR_ID_HEADER, actor.memberId);
    headers.delete(ROOM_ACTOR_GRANTS_HEADER);
    headers.set(ROOM_ACTOR_GRANTS_HEADER, grants.join(','));
    if (clientId !== null) {
      headers.set(ROOM_ACTOR_CLIENT_ID_HEADER, clientId);
    }

    return stub.fetch(new Request(c.req.raw, { headers }));
  });
}

async function answerAdmission(
  c: Context<ApiHonoEnv>,
  roomGrants: ComposedSubServers['roomGrants'],
  topic: string
): Promise<Response> {
  const unknown = roomTopicRefusal(topic);
  if (unknown !== null) return c.json({ error: unknown }, 403);
  const actor = await resolveRoomActor(c);
  const grants = await decideRoomGrants(roomGrants, { topic, actor });
  if (grants === null) return c.json({ error: 'undecided' }, 503);
  const refusal = roomRefusal(topic, grants);
  if (refusal === null) return c.body(null, 204);
  if (actor.sessionUnrecognised) {
    return c.json({ error: 'session not recognised' }, 401);
  }
  return c.json({ error: refusal }, 403);
}

function isWebSocketUpgrade(request: Request): boolean {
  return request.headers.get('upgrade')?.toLowerCase() === 'websocket';
}

function roomTopicRefusal(topic: string): string | null {
  return admittedRoomTopic(topic) ? null : 'unknown room';
}

function admittedRoomTopic(topic: string): boolean {
  if (topic.length === 0 || topic.length > ROOM_TOPIC_MAX_LENGTH) return false;
  if (topic.startsWith(SPACE_ROOM_PREFIX))
    return singleRoomId(topic.slice(SPACE_ROOM_PREFIX.length));
  if (topic.startsWith(MATCH_ROOM_PREFIX))
    return matchGameId(topic.slice(MATCH_ROOM_PREFIX.length));
  return false;
}

function singleRoomId(id: string): boolean {
  return id.length > 0 && !id.includes(':');
}

function matchGameId(id: string): boolean {
  let rest = id;
  while (rest.startsWith(REMATCH_GAME_PREFIX))
    rest = rest.slice(REMATCH_GAME_PREFIX.length);
  return singleRoomId(rest);
}

function roomRefusal(topic: string, grants: readonly string[]): string | null {
  const unknown = roomTopicRefusal(topic);
  if (unknown !== null) return unknown;
  if (topic.startsWith(SPACE_ROOM_PREFIX) && !spaceRoomAdmits(grants))
    return 'not in the space';
  if (topic.startsWith(MATCH_ROOM_PREFIX) && !matchRoomAdmits(grants))
    return 'not in a match space';
  return null;
}

type ResolvedRoomActor = RoomActor & {
  readonly sessionUnrecognised: boolean;
};

async function resolveRoomActor(
  c: Context<ApiHonoEnv>
): Promise<ResolvedRoomActor> {
  const request = c.req.raw;
  const bearer = parseBearer(request);
  const anonId = parseAnonId(request);

  if (anonId !== null && isUuid(anonId)) {
    const accountId = await tryResolveAccount(request, bearer, anonId);
    if (accountId !== null) {
      return {
        memberId: accountId,
        deviceId: anonId,
        accountId,
        sessionUnrecognised: false,
      };
    }
  }
  const deviceId = anonId ?? requireRequestStore().createId();
  return {
    memberId: deviceId,
    deviceId,
    accountId: null,
    sessionUnrecognised: bearer !== null,
  };
}

async function decideRoomGrants(
  roomGrants: ComposedSubServers['roomGrants'],
  args: { readonly topic: string; readonly actor: RoomActor }
): Promise<readonly string[] | null> {
  const { sqlClient, clock } = requireRequestStore();
  try {
    return await roomGrants({
      db: sqlClient,
      topic: args.topic,
      actor: {
        memberId: args.actor.memberId,
        deviceId: args.actor.deviceId,
        accountId: args.actor.accountId,
      },
      nowMs: clock.now(),
    });
  } catch {
    return null;
  }
}

async function tryResolveAccount(
  request: Request,
  bearerToken: string | null,
  deviceId: string
): Promise<string | null> {
  try {
    const { sqlClient, sessionAuth } = requireRequestStore();
    const headers = new Headers({ [ANON_ID_HEADER]: deviceId });
    if (bearerToken !== null)
      headers.set('Authorization', `Bearer ${bearerToken}`);
    const claims = await sessionAuth.resolveAuthContext(
      sqlClient,
      new Request(request.url, { headers })
    );
    return appAuth(claims)?.accountId ?? null;
  } catch {
    return null;
  }
}

function parseBearer(request: Request): string | null {
  const url = new URL(request.url);
  const q = url.searchParams.get('token')?.trim() ?? '';
  if (q.length > 0) return q;
  const header = request.headers.get('Authorization');
  if (header === null || !header.startsWith('Bearer ')) return null;
  const t = header.slice('Bearer '.length).trim();
  return t.length > 0 ? t : null;
}

function parseAnonId(request: Request): string | null {
  const url = new URL(request.url);
  const q = url.searchParams.get('anonId')?.trim() ?? '';
  if (q.length > 0) return q;
  const h = request.headers.get(ANON_ID_HEADER)?.trim() ?? '';
  return h.length > 0 ? h : null;
}

function parseClientId(request: Request): string | null {
  const url = new URL(request.url);
  const q = url.searchParams.get('clientId')?.trim() ?? '';
  if (q.length > 0 && isUuid(q)) return q;
  const h = request.headers.get(ROOM_ACTOR_CLIENT_ID_HEADER)?.trim() ?? '';
  return h.length > 0 && isUuid(h) ? h : null;
}
