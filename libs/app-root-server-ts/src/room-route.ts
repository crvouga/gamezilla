import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import {
  type AppAuth,
  appAuth,
  sessionAccountId,
} from '@libs/auth-shared-ts/auth-context';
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
import { mintRoomTicket, verifyRoomTicket } from './room-ticket';

export const ROOM_ACTOR_ID_HEADER = 'x-actor-id';

export const ROOM_ACTOR_CLIENT_ID_HEADER = 'x-actor-client-id';

export const ROOM_ACTOR_GRANTS_HEADER = 'x-actor-grants';

const SPACE_ROOM_PREFIX = 'space:';

const MATCH_ROOM_PREFIX = 'chess-match:';

const REMATCH_GAME_PREFIX = 'rematch:';

const ROOM_TOPIC_MAX_LENGTH = 256;

type RoomActor = {
  readonly memberId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
};

export function createRoomApp(roomGrants: ComposedSubServers['roomGrants']) {
  return new Hono<ApiHonoEnv>()
    .post('/room/ticket', issueRoomTicket)
    .get('/room', async (c) => {
      const topic =
        new URL(c.req.raw.url).searchParams.get('topic')?.trim() ?? '';
      if (topic.length === 0) {
        return c.json({ error: 'missing topic query parameter' }, 400);
      }
      const unknown = roomTopicRefusal(topic);
      if (unknown !== null) return c.json({ error: unknown }, 403);

      if (!isWebSocketUpgrade(c.req.raw))
        return await answerAdmission(c, roomGrants, topic);
      return await openRoom(c, roomGrants, topic);
    });
}

async function openRoom(
  c: Context<ApiHonoEnv>,
  roomGrants: ComposedSubServers['roomGrants'],
  topic: string
): Promise<Response> {
  const ns = c.env?.ROOM;
  if (ns === undefined || ns === null) {
    return c.json({ error: 'ROOM binding not configured' }, 503);
  }

  const actor = await resolveRoomActor(c.req.raw, topic);
  if (actor === null) return c.json({ error: 'invalid room ticket' }, 401);
  const grants = (await decideRoomGrants(roomGrants, { topic, actor })) ?? [];
  const refusal = roomRefusal(topic, grants);
  if (refusal !== null) return c.json({ error: refusal }, 403);
  const clientId = parseClientId(c.req.raw);
  const stub = ns.get(ns.idFromName(topic));
  const headers = new Headers(c.req.raw.headers);
  injectRequestHeaders(headers);
  headers.delete('Authorization');
  headers.set(ROOM_ACTOR_ID_HEADER, actor.memberId);
  headers.set(ROOM_ACTOR_GRANTS_HEADER, grants.join(','));
  if (clientId !== null) {
    headers.set(ROOM_ACTOR_CLIENT_ID_HEADER, clientId);
  }

  const url = new URL(c.req.raw.url);
  url.searchParams.delete('ticket');
  url.searchParams.delete('token');
  return stub.fetch(new Request(url, { headers }));
}

async function readTicketTopic(request: Request): Promise<string | null> {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== 'object' || body === null || !('topic' in body)) {
    return null;
  }
  return typeof body.topic === 'string' ? body.topic.trim() : null;
}

async function issueRoomTicket(c: Context<ApiHonoEnv>): Promise<Response> {
  const request = c.req.raw;
  const bearer = parseBearer(request);
  const deviceId = parseAnonId(request);
  if (bearer === null || deviceId === null || !isUuid(deviceId)) {
    return c.json({ error: 'session not recognised' }, 401);
  }
  const topic = await readTicketTopic(request);
  if (topic === null) return c.json({ error: 'missing room topic' }, 400);
  const unknown = roomTopicRefusal(topic);
  if (unknown !== null) return c.json({ error: unknown }, 403);

  const accountId = sessionAccountId(
    await tryResolveAuth(request, bearer, deviceId)
  );
  if (accountId === null) {
    return c.json({ error: 'session not recognised' }, 401);
  }
  const ticket = await mintRoomTicket({
    accountId,
    deviceId,
    topic,
  });
  return c.json({ ticket }, 200, { 'Cache-Control': 'no-store' });
}

async function answerAdmission(
  c: Context<ApiHonoEnv>,
  roomGrants: ComposedSubServers['roomGrants'],
  topic: string
): Promise<Response> {
  const actor = await resolveRoomActor(c.req.raw, topic);
  if (actor === null) return c.json({ error: 'invalid room ticket' }, 401);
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
  const limit = Math.floor(id.length / REMATCH_GAME_PREFIX.length);
  let rest = id;
  for (let step = 0; step < limit; step += 1) {
    if (!rest.startsWith(REMATCH_GAME_PREFIX)) break;
    rest = rest.slice(REMATCH_GAME_PREFIX.length);
  }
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
  request: Request,
  topic: string
): Promise<ResolvedRoomActor | null> {
  const ticket = new URL(request.url).searchParams.get('ticket');
  if (ticket !== null) {
    const claims = await verifyRoomTicket(ticket, topic);
    if (claims === null) return null;
    return {
      memberId: claims.accountId,
      accountId: claims.accountId,
      deviceId: claims.deviceId,
      sessionUnrecognised: false,
    };
  }
  const bearer = parseBearer(request);
  const anonId = parseAnonId(request);

  if (anonId !== null && isUuid(anonId)) {
    const auth = await tryResolveAuth(request, bearer, anonId);
    const accountId = auth?.accountId ?? null;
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

async function tryResolveAuth(
  request: Request,
  bearerToken: string | null,
  deviceId: string
): Promise<AppAuth | null> {
  try {
    const { sqlClient, sessionAuth } = requireRequestStore();
    const headers = new Headers({ [ANON_ID_HEADER]: deviceId });
    if (bearerToken !== null)
      headers.set('Authorization', `Bearer ${bearerToken}`);
    const url = new URL(request.url);
    url.search = '';
    const claims = await sessionAuth.resolveAuthContext(
      sqlClient,
      new Request(url, { headers })
    );
    return appAuth(claims);
  } catch {
    return null;
  }
}

function parseBearer(request: Request): string | null {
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
