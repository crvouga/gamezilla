import { describe, expect, test } from 'bun:test';
import {
  createRoomApp,
  ROOM_ACTOR_GRANTS_HEADER,
  ROOM_ACTOR_ID_HEADER,
} from '@libs/app-root-server-ts/room-route';
import type { ApiRequestAsyncStore } from '@libs/app-root-shared-ts/request-scope';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { AnonUserService } from '@libs/auth-shared-ts/anon-user-service';
import {
  ANON_ID_HEADER,
  SessionAuth,
} from '@libs/auth-shared-ts/session-middleware';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import type { RoomGrantsCtx } from '@libs/sub-shared-ts/server';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import {
  ACCOUNT_ID,
  INSTALL_ID,
  NO_BEARER_AUTH_SERVER,
  requestStore,
  SESSION_BEARER,
  TrackingSessionAuth,
  unusedSqlClient,
  withTicketFixture,
} from './room-gateway.fixture';

const TOPIC = 'space:the-space';
const START_MS = 1_000;

function plainStore(): ApiRequestAsyncStore {
  const time = createHarnessAdapters({ seed: 1, startMs: START_MS });
  return requestStore(
    time,
    unusedSqlClient,
    new SessionAuth(NO_BEARER_AUTH_SERVER, time)
  );
}

const store = plainStore();

async function withBoundDevice(
  anonymous: boolean,
  body: (store: ApiRequestAsyncStore) => Promise<void>
): Promise<void> {
  const time = createHarnessAdapters({ seed: 1, startMs: START_MS });
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileSqliteSchema(
      db,
      registerTables([...AUTH_TABLES, ...OUTBOX_TABLES])
    );
    await new AnonUserService(db, time).ensureForDevice({
      deviceId: INSTALL_ID,
      userId: ACCOUNT_ID,
    });
    if (!anonymous)
      await db.run(
        sql`UPDATE auth_users SET is_anon = 0 WHERE id = ${ACCOUNT_ID}`
      );
    await body(
      requestStore(time, db, new SessionAuth(NO_BEARER_AUTH_SERVER, time))
    );
  } finally {
    await db.disconnect();
  }
}

function grantingAndRecording(seen: RoomGrantsCtx[]) {
  return (ctx: RoomGrantsCtx): Promise<readonly string[]> => {
    seen.push(ctx);
    return Promise.resolve(['spaces:participate', 'spaces:select-game']);
  };
}

function grantsOnlyForAccount(ctx: RoomGrantsCtx): Promise<readonly string[]> {
  return Promise.resolve(
    ctx.actor.accountId === ACCOUNT_ID ? ['spaces:participate'] : []
  );
}

function recordingRoomHost() {
  const forwarded: Request[] = [];
  const names: string[] = [];
  return {
    forwarded,
    names,
    ROOM: {
      idFromName: (name: string) => {
        names.push(name);
        return { name };
      },
      get: () => ({
        fetch: (request: Request) => {
          forwarded.push(request);
          return Promise.resolve(new Response(null, { status: 200 }));
        },
      }),
    },
  };
}

async function upgrade(
  grantsFor: (ctx: RoomGrantsCtx) => Promise<readonly string[]>,
  headers: Record<string, string>,
  requestStore = store,
  query = ''
) {
  const host = recordingRoomHost();
  const app = createRoomApp(grantsFor);
  const response = await apiRequestAsyncLocalStorage.run(requestStore, () =>
    app.request(
      `/room?topic=${encodeURIComponent(TOPIC)}&anonId=${INSTALL_ID}${query}`,
      { headers: { upgrade: 'websocket', ...headers } },
      { ROOM: host.ROOM }
    )
  );
  return { response, forwarded: host.forwarded, names: host.names };
}

describe('room gateway: the grants a connection is admitted with', () => {
  // regression: room-guest-identity-uses-install
  test('a guest connects as the same account that started their space', async () => {
    await withBoundDevice(true, async (boundStore) => {
      const seen: RoomGrantsCtx[] = [];
      const result = await upgrade(grantingAndRecording(seen), {}, boundStore);
      expect(result.response.status).toBe(200);
      expect(result.forwarded[0]?.headers.get(ROOM_ACTOR_ID_HEADER)).toBe(
        ACCOUNT_ID
      );
      expect(seen[0]?.actor).toEqual({
        memberId: ACCOUNT_ID,
        accountId: ACCOUNT_ID,
        deviceId: INSTALL_ID,
      });
    });
  });

  test('an unauthenticated device cannot claim its bound signed-in account', async () => {
    await withBoundDevice(false, async (boundStore) => {
      const result = await upgrade(grantsOnlyForAccount, {}, boundStore);
      expect(result.response.status).toBe(403);
      expect(result.forwarded).toEqual([]);
    });
  });

  test('a client cannot forge grants: its own value is replaced', async () => {
    const result = await upgrade(() => Promise.resolve([]), {
      [ROOM_ACTOR_GRANTS_HEADER]: 'spaces:select-game',
    });
    expect(result.response.status).toBe(403);
    expect(await result.response.json()).toEqual({ error: 'not in the space' });
    expect(result.forwarded).toEqual([]);
  });
});

describe('room gateway: the decisions forwarded to the space', () => {
  test('forwards what the subs decided for the resolved actor', async () => {
    const seen: RoomGrantsCtx[] = [];
    const result = await upgrade((ctx) => {
      seen.push(ctx);
      return Promise.resolve(['spaces:participate', 'spaces:select-game']);
    }, {});
    expect(result.response.status).toBe(200);
    expect(result.forwarded).toHaveLength(1);
    const request = present(result.forwarded[0], 'result.forwarded[0]');
    expect(request.headers.get(ROOM_ACTOR_GRANTS_HEADER)).toBe(
      'spaces:participate,spaces:select-game'
    );
    expect(request.headers.get(ROOM_ACTOR_ID_HEADER)).toBe(INSTALL_ID);
    expect(seen.map((ctx) => [ctx.topic, ctx.actor, ctx.nowMs])).toEqual([
      [
        TOPIC,
        { memberId: INSTALL_ID, deviceId: INSTALL_ID, accountId: null },
        START_MS,
      ],
    ]);
  });

  test('a failed decision refuses the space connection', async () => {
    const result = await upgrade(() => Promise.reject(new Error('db down')), {
      [ROOM_ACTOR_GRANTS_HEADER]: 'spaces:select-game',
    });
    expect(result.response.status).toBe(403);
    expect(result.forwarded).toEqual([]);
  });
});

async function askAdmission(
  grantsFor: (ctx: RoomGrantsCtx) => Promise<readonly string[]>,
  query: string,
  requestStore = store,
  headers: Record<string, string> = {}
) {
  const host = recordingRoomHost();
  const app = createRoomApp(grantsFor);
  const response = await apiRequestAsyncLocalStorage.run(requestStore, () =>
    app.request(
      `/room?topic=${encodeURIComponent(TOPIC)}&anonId=${INSTALL_ID}${query}`,
      { headers },
      { ROOM: host.ROOM }
    )
  );
  return { response, forwarded: host.forwarded, names: host.names };
}

class RejectingSessionAuth extends SessionAuth {
  override async resolveAuthContext(): Promise<
    Readonly<Record<string, unknown>>
  > {
    throw new Error('auth:expired');
  }
}

describe('room gateway: whether a device would be admitted, without connecting', () => {
  test('a device in the space is admitted', async () => {
    const result = await askAdmission(
      () => Promise.resolve(['spaces:participate']),
      ''
    );
    expect(result.response.status).toBe(204);
    expect(result.forwarded).toEqual([]);
  });

  test('a device not in the space is refused, saying why', async () => {
    const result = await askAdmission(() => Promise.resolve([]), '');
    expect(result.response.status).toBe(403);
    expect(await result.response.json()).toEqual({ error: 'not in the space' });
    expect(result.forwarded).toEqual([]);
  });

  test('a session the gateway does not recognise is not a refusal by the room', async () => {
    const time = createHarnessAdapters({ seed: 1, startMs: START_MS });
    const result = await askAdmission(
      grantsOnlyForAccount,
      '',
      requestStore(
        time,
        unusedSqlClient,
        new RejectingSessionAuth(NO_BEARER_AUTH_SERVER, time)
      ),
      { Authorization: 'Bearer expired-session' }
    );
    expect(result.response.status).toBe(401);
    expect(result.forwarded).toEqual([]);
  });

  test('a decision that failed is not a refusal', async () => {
    const result = await askAdmission(
      () => Promise.reject(new Error('db down')),
      ''
    );
    expect(result.response.status).toBe(503);
    expect(result.forwarded).toEqual([]);
  });

  test('a host without room bindings still answers', async () => {
    const app = createRoomApp(() => Promise.resolve(['spaces:participate']));
    const response = await apiRequestAsyncLocalStorage.run(store, () =>
      app.request(
        `/room?topic=${encodeURIComponent(TOPIC)}&anonId=${INSTALL_ID}`
      )
    );
    expect(response.status).toBe(204);
  });
});

function requestTicket(
  store: ApiRequestAsyncStore,
  topic: string,
  authorization?: string
): Promise<Response> {
  const app = createRoomApp(grantsOnlyForAccount);
  const headers = new Headers({
    [ANON_ID_HEADER]: INSTALL_ID,
    'Content-Type': 'application/json',
  });
  if (authorization !== undefined) headers.set('Authorization', authorization);
  return apiRequestAsyncLocalStorage.run(store, async () =>
    app.request('/room/ticket', {
      method: 'POST',
      headers,
      body: JSON.stringify({ topic }),
    })
  );
}

async function issueTicket(
  store: ApiRequestAsyncStore,
  topic = TOPIC
): Promise<string> {
  const response = await requestTicket(
    store,
    topic,
    `Bearer ${SESSION_BEARER}`
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('ticket' in body) ||
    typeof body.ticket !== 'string'
  ) {
    throw new Error('expected a room ticket');
  }
  return body.ticket;
}

function ticketQuery(ticket: string): string {
  return `&ticket=${encodeURIComponent(ticket)}`;
}

async function expectInvalidTicket(
  store: ApiRequestAsyncStore,
  ticket: string
) {
  const admission = await askAdmission(
    grantingAndRecording([]),
    ticketQuery(ticket),
    store
  );
  const connection = await upgrade(
    grantingAndRecording([]),
    {},
    store,
    ticketQuery(ticket)
  );
  for (const result of [admission, connection]) {
    expect(result.response.status).toBe(401);
    expect(result.names).toEqual([]);
    expect(result.forwarded).toEqual([]);
  }
}

describe('room gateway authentication', () => {
  test('a query token cannot authenticate a session that works in a header', async () => {
    const time = createHarnessAdapters({ seed: 1, startMs: START_MS });
    const auth = new TrackingSessionAuth(NO_BEARER_AUTH_SERVER, time);
    const store = requestStore(time, unusedSqlClient, auth);
    const query = `&token=${SESSION_BEARER}`;
    const admission = await askAdmission(grantsOnlyForAccount, query, store);
    const connection = await upgrade(grantsOnlyForAccount, {}, store, query);
    expect(admission.response.status).toBe(403);
    expect(connection.response.status).toBe(403);
    expect(connection.forwarded).toEqual([]);
    expect(auth.bearers).toEqual([null, null]);

    const header = await upgrade(
      grantsOnlyForAccount,
      { Authorization: `Bearer ${SESSION_BEARER}` },
      store
    );
    expect(header.response.status).toBe(200);
  });

  test('an admission ticket supplies the account and is refused on reuse', async () => {
    await withTicketFixture(async ({ store, auth }) => {
      const ticket = await issueTicket(store);
      const admission = await askAdmission(
        grantsOnlyForAccount,
        ticketQuery(ticket),
        store
      );
      expect(admission.response.status).toBe(204);
      await expectInvalidTicket(store, ticket);
      expect(auth.bearers).toEqual([`Bearer ${SESSION_BEARER}`]);
    });
  });

  test('an upgrade ticket supplies the account and is refused on reuse', async () => {
    await withTicketFixture(async ({ store, auth }) => {
      const ticket = await issueTicket(store);
      const connection = await upgrade(
        grantsOnlyForAccount,
        {},
        store,
        ticketQuery(ticket)
      );
      expect(connection.response.status).toBe(200);
      const forwarded = present(connection.forwarded[0], 'forwarded request');
      expect(forwarded.headers.get(ROOM_ACTOR_ID_HEADER)).toBe(ACCOUNT_ID);
      expect(new URL(forwarded.url).searchParams.has('ticket')).toBe(false);
      await expectInvalidTicket(store, ticket);
      expect(auth.bearers).toEqual([`Bearer ${SESSION_BEARER}`]);
    });
  });

  test('minting refuses missing and unknown sessions for a bound guest', async () => {
    await withBoundDevice(true, async (store) => {
      const missing = await requestTicket(store, TOPIC);
      const unknown = await requestTicket(store, TOPIC, 'Bearer unknown');
      expect(missing.status).toBe(401);
      expect(unknown.status).toBe(401);
    });
  });
});

test('redeeming a ticket prunes expired uses and retains live uses', async () => {
  await withTicketFixture(async ({ store, time }) => {
    const admit = (ticket: string) =>
      askAdmission(grantsOnlyForAccount, ticketQuery(ticket), store);
    const first = await admit(await issueTicket(store));
    expect(first.response.status).toBe(204);
    time.clock.advance(30_000);
    const liveTicket = await issueTicket(store);
    expect((await admit(liveTicket)).response.status).toBe(204);
    time.clock.advance(30_000);
    const latest = await admit(await issueTicket(store));
    expect(latest.response.status).toBe(204);
    const uses = await store.sqlClient.query(sql<{ id: string }>`
      SELECT id FROM auth_consumed_room_tickets
    `);
    expect(uses).toHaveLength(2);
    await expectInvalidTicket(store, liveTicket);
  });
});

describe('room gateway rejects invalid tickets', () => {
  test('a ticket for another topic is refused', async () => {
    await withTicketFixture(async ({ store }) => {
      await expectInvalidTicket(
        store,
        await issueTicket(store, 'space:elsewhere')
      );
    });
  });

  test('a ticket expires at 60 seconds', async () => {
    await withTicketFixture(async ({ store, time }) => {
      const ticket = await issueTicket(store);
      time.clock.advance(60_000);
      await expectInvalidTicket(store, ticket);
    });
  });

  test('a ticket with a changed signature is refused', async () => {
    await withTicketFixture(async ({ store }) => {
      const ticket = await issueTicket(store);
      const sigStart = ticket.indexOf('.') + 1;
      const changed = ticket[sigStart] === 'A' ? 'B' : 'A';
      await expectInvalidTicket(
        store,
        `${ticket.slice(0, sigStart)}${changed}${ticket.slice(sigStart + 1)}`
      );
    });
  });
});

function countingRoomNamespace() {
  const calls: string[] = [];
  return {
    calls,
    ROOM: {
      idFromName: (name: string) => {
        calls.push(`idFromName:${name}`);
        return { name };
      },
      get: () => {
        calls.push('get');
        return {
          fetch: () => {
            calls.push('fetch');
            return Promise.resolve(new Response(null, { status: 200 }));
          },
        };
      },
    },
  };
}

async function askTopic(
  topic: string,
  grants: readonly string[],
  upgrade: boolean
) {
  const host = countingRoomNamespace();
  const app = createRoomApp(() => Promise.resolve(grants));
  const response = await apiRequestAsyncLocalStorage.run(store, () =>
    app.request(
      `/room?topic=${encodeURIComponent(topic)}&anonId=${INSTALL_ID}`,
      upgrade ? { headers: { upgrade: 'websocket' } } : {},
      { ROOM: host.ROOM }
    )
  );
  return { response, calls: host.calls };
}

describe('room gateway: topics that are not a space or a match', () => {
  test('an unknown prefix or an empty id is refused and no room is created', async () => {
    const tooLong = `space:${'a'.repeat(251)}`;
    expect(tooLong.length).toBe(257);
    for (const topic of [
      'other:abc',
      'space:',
      'space:a:b',
      'chess-match:',
      'chess-match:rematch:',
      'chess-match:foo:bar',
      tooLong,
    ]) {
      for (const upgrade of [true, false]) {
        const result = await askTopic(topic, ['spaces:participate'], upgrade);
        expect(result.response.status).toBe(403);
        expect(await result.response.json()).toEqual({ error: 'unknown room' });
        expect(result.calls).toEqual([]);
      }
    }
  });

  test('a match id or a rematch of one still reaches the room', async () => {
    const gameId = '68148fea-7fbd-4134-ae05-4b35fbfa1bcb';
    for (const topic of [
      `chess-match:${gameId}`,
      `chess-match:rematch:${gameId}`,
      `chess-match:rematch:rematch:${gameId}`,
      'chess-match:alice+bob',
    ]) {
      const result = await askTopic(topic, ['chess:multiplayer-watch'], true);
      expect(result.response.status).toBe(200);
      expect(result.calls[0]).toBe(`idFromName:${topic}`);
    }
  });

  test('a space id of 256 characters still reaches the room', async () => {
    const topic = `space:${'a'.repeat(250)}`;
    expect(topic.length).toBe(256);
    const result = await askTopic(topic, ['spaces:participate'], true);
    expect(result.response.status).toBe(200);
    expect(result.calls[0]).toBe(`idFromName:${topic}`);
  });
});
