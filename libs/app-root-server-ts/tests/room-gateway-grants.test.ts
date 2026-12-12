import { describe, expect, test } from 'bun:test';
import {
  createRoomApp,
  ROOM_ACTOR_GRANTS_HEADER,
  ROOM_ACTOR_ID_HEADER,
} from '@libs/app-root-server-ts/room-route';
import type { ApiRequestAsyncStore } from '@libs/app-root-shared-ts/request-scope';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { AnonUserService } from '@libs/auth-shared-ts/anon-user-service';
import { SessionAuth } from '@libs/auth-shared-ts/session-middleware';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import type { RoomGrantsCtx } from '@libs/sub-shared-ts/server';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  createHarnessAdapters,
  type HarnessAdapters,
} from '@pkgs/uuid-shared-ts/harness-adapters';

const INSTALL_ID = '0b6f6a52-5f0e-4a39-9d1c-2f7f3f1f7a10';
const TOPIC = 'space:the-space';
const ACCOUNT_ID = '68148fea-7fbd-4134-ae05-4b35fbfa1bcb';
const START_MS = 1_000;

function unused(): never {
  throw new Error('port is not used by the room gateway');
}

const unusedSqlClient: SqlClient = {
  connect: unused,
  disconnect: unused,
  query: unused,
  run: unused,
  transaction: unused,
  prepare: unused,
};

const unusedPorts: Pick<
  ApiRequestAsyncStore,
  'objectStore' | 'kv' | 'secretStore' | 'http'
> = {
  objectStore: {
    get: unused,
    put: unused,
    head: unused,
    delete: unused,
    deleteMany: unused,
    getUri: unused,
    listKeys: unused,
    withPrefix: unused,
  },
  kv: { get: unused, put: unused, zap: unused, tx: unused },
  secretStore: {
    getRequired: unused,
    getOptional: unused,
    getRequiredMany: unused,
    getOptionalMany: unused,
    setSecret: unused,
  },
  http: { fetch: unused },
};

const NO_BEARER_AUTH_SERVER: AuthServerPort = {
  provider: 'room-gateway-test',
  verifySessionToken: async () => null,
  getUser: async () => null,
  deleteUser: async () => {},
};

function requestStore(
  time: HarnessAdapters,
  sqlClient: SqlClient,
  sessionAuth: SessionAuth
): ApiRequestAsyncStore {
  return {
    ...unusedPorts,
    sqlClient,
    sessionAuth,
    clock: time.clock,
    timers: time.timers,
    createId: time.createId,
  };
}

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
  return {
    forwarded,
    ROOM: {
      idFromName: (name: string) => ({ name }),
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
  requestStore = store
) {
  const host = recordingRoomHost();
  const app = createRoomApp(grantsFor);
  const response = await apiRequestAsyncLocalStorage.run(requestStore, () =>
    app.request(
      `/room?topic=${encodeURIComponent(TOPIC)}&anonId=${INSTALL_ID}`,
      { headers: { upgrade: 'websocket', ...headers } },
      { ROOM: host.ROOM }
    )
  );
  return { response, forwarded: host.forwarded };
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
  requestStore = store
) {
  const host = recordingRoomHost();
  const app = createRoomApp(grantsFor);
  const response = await apiRequestAsyncLocalStorage.run(requestStore, () =>
    app.request(
      `/room?topic=${encodeURIComponent(TOPIC)}&anonId=${INSTALL_ID}${query}`,
      {},
      { ROOM: host.ROOM }
    )
  );
  return { response, forwarded: host.forwarded };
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
      '&token=expired-session',
      requestStore(
        time,
        unusedSqlClient,
        new RejectingSessionAuth(NO_BEARER_AUTH_SERVER, time)
      )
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
      const result = await askTopic(
        topic,
        ['chess:multiplayer-watch'],
        true
      );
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
