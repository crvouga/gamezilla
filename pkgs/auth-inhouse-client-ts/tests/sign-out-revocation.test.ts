import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import {
  SIGN_OUT_RETRY_DELAYS_MS,
  SIGN_OUT_UNCONFIRMED_ERROR,
} from '@pkgs/auth-inhouse-client-ts/sign-out-revocations';
import {
  type AuthClientStorage,
  createBearerTokenStore,
  createInMemoryAuthClientStorage,
} from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const BASE_URL = 'http://auth.test';
const BEARER_KEY = 'myapp.auth.bearer';
const LONGEST_RETRY_MS = Math.max(...SIGN_OUT_RETRY_DELAYS_MS);

function authServer() {
  let reachable = true;
  const revoked: string[] = [];
  return {
    revoked,
    setReachable(next: boolean) {
      reachable = next;
    },
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!reachable) throw new TypeError('fetch failed');
      const url = String(input);
      if (url.endsWith('/auth/sign-out')) {
        const bearer = new Headers(init?.headers).get('authorization') ?? '';
        revoked.push(bearer.replace(/^Bearer /, ''));
        return Response.json({ ok: true });
      }
      return new Response('{}', { status: 401 });
    },
  };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 200; turn++) await Promise.resolve();
}

async function openDevice(args: {
  readonly storage: AuthClientStorage;
  readonly server: ReturnType<typeof authServer>;
  readonly time: ReturnType<typeof createHarnessClock>;
}) {
  const bearerStore = createBearerTokenStore({
    storage: args.storage,
    storageKey: BEARER_KEY,
  });
  const port = createInhouseAuthClient({
    baseURL: BASE_URL,
    ...args.time,
    fetch: args.server.fetch,
    bearerStore,
    callbackUrl: 'myapp://callback',
  });
  await settle();
  return { port, bearerStore };
}

describe('a session signed out while the server is unreachable still ends on the server', () => {
  // regression: sign-out-offline-session-stays-valid
  test('the device keeps retrying the sign-out until the server confirms it', async () => {
    const time = createHarnessClock();
    const server = authServer();
    const storage = createInMemoryAuthClientStorage();
    const device = await openDevice({ storage, server, time });
    await device.bearerStore.write('session-a');

    server.setReachable(false);
    await expect(device.port.signOut()).rejects.toThrow(
      SIGN_OUT_UNCONFIRMED_ERROR
    );
    expect(await device.bearerStore.read()).toBeNull();
    expect(server.revoked).toEqual([]);

    time.clock.advance(
      present(SIGN_OUT_RETRY_DELAYS_MS[0], 'SIGN_OUT_RETRY_DELAYS_MS[0]')
    );
    await settle();
    expect(server.revoked).toEqual([]);

    server.setReachable(true);
    time.clock.advance(LONGEST_RETRY_MS);
    await settle();
    expect(server.revoked).toEqual(['session-a']);
    expect(await device.bearerStore.pendingRevocations()).toEqual([]);
  });

  test('a sign-out still owed when the app closes is sent when it opens again', async () => {
    const time = createHarnessClock();
    const server = authServer();
    const storage = createInMemoryAuthClientStorage();
    const before = await openDevice({ storage, server, time });
    await before.bearerStore.write('session-a');
    server.setReachable(false);
    await expect(before.port.signOut()).rejects.toThrow(
      SIGN_OUT_UNCONFIRMED_ERROR
    );

    server.setReachable(true);
    const reopened = await openDevice({
      storage,
      server,
      time: createHarnessClock(),
    });

    expect(server.revoked).toEqual(['session-a']);
    expect(await reopened.bearerStore.pendingRevocations()).toEqual([]);
  });
});

describe('a session signed out while the server is unreachable still ends on the server', () => {
  test('every session signed out during an outage of any length ends once the server answers', async () => {
    await assertProperty(
      'owed sign-outs drain after any outage',
      fc.asyncProperty(
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 0, max: 10 }),
        async (sessions, failedRetries) => {
          const time = createHarnessClock();
          const server = authServer();
          const device = await openDevice({
            storage: createInMemoryAuthClientStorage(),
            server,
            time,
          });
          server.setReachable(false);
          const signedOut: string[] = [];
          for (let index = 0; index < sessions; index++) {
            const token = `session-${String(index)}`;
            await device.bearerStore.write(token);
            await expect(device.port.signOut()).rejects.toThrow(
              SIGN_OUT_UNCONFIRMED_ERROR
            );
            await settle();
            signedOut.push(token);
          }
          for (let retry = 0; retry < failedRetries; retry++) {
            time.clock.advance(LONGEST_RETRY_MS);
            await settle();
          }
          server.setReachable(true);
          time.clock.advance(LONGEST_RETRY_MS);
          await settle();
          expect([...new Set(server.revoked)].sort()).toEqual(signedOut);
          expect(await device.bearerStore.pendingRevocations()).toEqual([]);
        }
      )
    );
  });
});
