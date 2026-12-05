import { describe, expect, test } from 'bun:test';
import { isSyntheticMonitor } from '@pkgs/auth-inhouse-server-ts/synthetic-monitor';
import {
  requestSyntheticMonitorSignIn,
  SYNTHETIC_MONITOR_CODE_PATH,
} from '@pkgs/auth-inhouse-shared-ts/synthetic-monitor';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { sessionUserIdOf, stringFieldOf } from './json-body';
import {
  API,
  boot,
  CALLBACK,
  exchange,
  monitorUserRows,
  PREFIX,
  postCode,
  TOKEN,
} from './synthetic-monitor-fixture';

const ROUND_TRIP_TIMEOUT_MS = 30_000;

async function answers404WithoutConfiguredToken(): Promise<void> {
  const booted = await boot(null);
  expect((await postCode(booted, TOKEN, CALLBACK)).status).toBe(404);
}

async function refusesForeignBearers(): Promise<void> {
  const booted = await boot(TOKEN);
  expect((await postCode(booted, null, CALLBACK)).status).toBe(401);
  await assertProperty(
    'synthetic-monitor rejects foreign tokens',
    fc.asyncProperty(
      fc
        .string({ minLength: 1, maxLength: 80 })
        .filter((s) => s.trim().length > 0 && s.trim() !== TOKEN),
      async (presented) => {
        const res = await postCode(booted, presented, CALLBACK);
        expect(res.status).toBe(401);
        expect(JSON.stringify(await res.json())).not.toContain('code=');
      }
    )
  );
}

async function refusesUntrustedCallbacks(): Promise<void> {
  const booted = await boot(TOKEN);
  await assertProperty(
    'synthetic-monitor callback must be trusted',
    fc.asyncProperty(
      fc
        .domain()
        .filter(
          (d) =>
            ![new URL(API).hostname, new URL(CALLBACK).hostname].includes(d)
        ),
      async (host) => {
        const res = await postCode(
          booted,
          TOKEN,
          `https://${host}/sso-callback`
        );
        expect(res.status).toBe(400);
      }
    )
  );
}

async function completeSingleUseSignIn(
  booted: Awaited<ReturnType<typeof boot>>
): Promise<string> {
  const signIn = await requestSyntheticMonitorSignIn({
    http: booted.http,
    apiOrigin: API,
    apiPathPrefix: PREFIX,
    token: TOKEN,
    callbackUrl: CALLBACK,
  });
  expect(signIn.redirectUrl.startsWith(`${CALLBACK}?code=`)).toBe(true);
  const first = await exchange(booted, signIn.redirectUrl);
  expect(first.status).toBe(200);
  const userId = sessionUserIdOf(await first.json());
  expect(isSyntheticMonitor(userId)).toBe(true);
  expect((await exchange(booted, signIn.redirectUrl)).status).toBe(400);
  return userId;
}

async function singleUseRoundTrip(signIns: number): Promise<void> {
  const booted = await boot(TOKEN);
  const users = new Set<string>();
  for (let i = 0; i < signIns; i += 1) {
    users.add(await completeSingleUseSignIn(booted));
  }
  expect(users.size).toBe(signIns);
  expect(await monitorUserRows(booted)).toBe(signIns);
}

describe('synthetic-monitor sign-in', () => {
  test(
    'answers 404 when no token is configured',
    answers404WithoutConfiguredToken
  );

  test(
    'any bearer other than the configured token is refused',
    refusesForeignBearers
  );

  test(
    'untrusted callback origins never receive a code',
    refusesUntrustedCallbacks
  );

  test(
    'every sign-in yields a single-use code for a fresh monitor user',
    async () => {
      await assertProperty(
        'synthetic-monitor round trip',
        fc.asyncProperty(fc.integer({ min: 1, max: 3 }), singleUseRoundTrip)
      );
    },
    ROUND_TRIP_TIMEOUT_MS
  );
});

test('independent monitor participants cannot select an arbitrary person', async () => {
  const booted = await boot(TOKEN);
  for (const peer of [false, true]) {
    const signIn = await requestSyntheticMonitorSignIn({
      http: booted.http,
      apiOrigin: API,
      apiPathPrefix: PREFIX,
      token: TOKEN,
      callbackUrl: CALLBACK,
      peer,
    });
    const response = await exchange(booted, signIn.redirectUrl);
    expect(response.status).toBe(200);
    const userId = sessionUserIdOf(await response.json());
    expect(userId).not.toBe('someone-else');
    expect(isSyntheticMonitor(userId)).toBe(true);
  }
  expect(isSyntheticMonitor('someone-else')).toBe(false);
  const response = await booted.http.fetch(
    `${API}${PREFIX}${SYNTHETIC_MONITOR_CODE_PATH}`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        callbackUrl: CALLBACK,
        userId: 'someone-else',
        peer: 'someone-else',
      }),
    }
  );
  const redirectUrl = stringFieldOf(await response.json(), 'redirectUrl');
  const userId = sessionUserIdOf(
    await (await exchange(booted, redirectUrl)).json()
  );
  expect(isSyntheticMonitor(userId)).toBe(true);
  expect(userId).not.toBe('someone-else');
});
