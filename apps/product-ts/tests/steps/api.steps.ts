// @io-wall-ok clock timers network

import { expect } from 'bun:test';
import { resolve4, resolve6 } from 'node:dns/promises';
import { connect } from 'node:tls';
import { envHostnames } from '@libs/infra-shared-ts/env-file';
import { waitForHttp } from '@libs/secrets-server-ts/wait-for-http';
import { googleRedirectUri } from '@libs/secrets-shared-ts/google-oauth-client';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { Then, WARMUP_MS, When } from './define';

const DAY_MS = 24 * 60 * 60 * 1000;
const SIGN_IN_ANSWER = 'sign-in-answer';

async function addresses(host: string): Promise<string[]> {
  const settled = await Promise.allSettled([resolve4(host), resolve6(host)]);
  return settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

function certificateValidTo(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port: 443, servername: host }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      resolve(Date.parse(cert.valid_to));
    });
    socket.setTimeout(15_000, () => {
      socket.destroy();
      reject(new Error(`TLS handshake with ${host} timed out`));
    });
    socket.on('error', reject);
  });
}

type CheckJson = {
  readonly status: string | undefined;
  readonly output: string | undefined;
};

type ReadinessJson = {
  readonly status: string | undefined;
  readonly checks: Record<string, readonly CheckJson[]>;
};

function optionalString(record: object, key: string): string | undefined {
  const found: unknown = Reflect.get(record, key);
  return typeof found === 'string' ? found : undefined;
}

function checkJson(value: unknown): CheckJson {
  if (typeof value !== 'object' || value === null)
    throw new Error('a readiness check is not an object');
  return {
    status: optionalString(value, 'status'),
    output: optionalString(value, 'output'),
  };
}

function checksJson(value: unknown): Record<string, readonly CheckJson[]> {
  if (typeof value !== 'object' || value === null)
    throw new Error('readiness checks are not an object');
  return Object.fromEntries(
    Object.entries(value).map(([name, results]) => {
      if (!Array.isArray(results))
        throw new Error(`readiness check ${name} is not a list`);
      return [name, results.map(checkJson)];
    })
  );
}

function readinessBody(text: string | null | undefined): ReadinessJson {
  const parsed: unknown = JSON.parse(text ?? '{}');
  if (typeof parsed !== 'object' || parsed === null)
    throw new Error('the readiness body is not an object');
  const checks: unknown = Reflect.get(parsed, 'checks');
  return {
    status: optionalString(parsed, 'status'),
    checks: checks === undefined ? {} : checksJson(checks),
  };
}

function failingChecks(body: ReadinessJson): string[] {
  const failing: string[] = [];
  for (const [name, results] of Object.entries(body.checks ?? {})) {
    for (const check of results) {
      if (check.status !== 'pass') {
        failing.push(`${name}: ${check.output ?? check.status}`);
      }
    }
  }
  return failing;
}

Then('people can find the app at every one of its addresses', async (w) => {
  const unresolved: string[] = [];
  for (const host of envHostnames(w.deployed())) {
    if ((await addresses(host)).length === 0) unresolved.push(host);
  }
  expect(unresolved).toEqual([]);
});

Then(
  'people reach every address of the app securely for {int} more days',
  async (w, minDays: number) => {
    const expiring: string[] = [];
    for (const host of envHostnames(w.deployed())) {
      const daysLeft =
        ((await certificateValidTo(host)) - wallClock.now()) / DAY_MS;
      if (daysLeft <= minDays) {
        expiring.push(`${host}: ${daysLeft.toFixed(1)} days left`);
      }
    }
    expect(expiring).toEqual([]);
  }
);

Then('the app answers people', async (w) => {
  const result = await waitForHttp(`${w.origins.api}/api/health`, {
    label: 'API /api/health',
    maxWaitMs: WARMUP_MS,
  });
  expect(result.status).toBe(200);
});

Then('everything the app needs to answer people is ready', async (w) => {
  const result = await waitForHttp(`${w.origins.api}/api/health/ready`, {
    label: 'API /api/health/ready',
    maxWaitMs: WARMUP_MS,
  });
  const body = readinessBody(result.body);
  expect(failingChecks(body), 'failing readiness checks').toEqual([]);
  expect(result.status).toBe(200);
  expect(body.status).toBe('pass');
});

When('a person on the web finishes signing in', async (w) => {
  const res = await w.http.fetch(`${w.origins.api}/api/auth/session`, {
    method: 'POST',
    headers: { origin: w.origins.web, 'content-type': 'application/json' },
    body: JSON.stringify({ code: `health-${w.env.env}` }),
  });
  await res.body?.cancel();
  w.memo.set(SIGN_IN_ANSWER, res);
});

Then('the app on the web knows whether they are signed in', (w) => {
  const res = w.memo.get(SIGN_IN_ANSWER);
  if (!(res instanceof Response))
    throw new Error('the sign-in exchange was not recorded');
  expect(res.status, 'the API did not answer the exchange').toBeLessThan(500);
  expect(res.headers.get('access-control-allow-origin')).toBe(w.origins.web);
  expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  expect(res.headers.get('access-control-expose-headers') ?? '').toContain(
    'set-auth-token'
  );
});

Then(
  'starting a Google sign-in hands the person to Google with the way back to the app',
  async (w) => {
    const callbackUrl = `${w.origins.web}/sso-callback`;
    const launch = `${w.origins.api}/api/auth/oauth/launch?provider=google&callbackUrl=${encodeURIComponent(callbackUrl)}`;
    const result = await waitForHttp(launch, {
      label: 'Google OAuth launch',
      maxWaitMs: WARMUP_MS,
      accept: (r) =>
        r.status !== undefined &&
        r.status > 0 &&
        r.status !== 502 &&
        r.status !== 504,
    });
    expect(result.body ?? '', 'API returned an error body').not.toContain(
      'api misconfigured'
    );
    expect(result.status).toBe(302);
    const authorize = new URL(result.location ?? '');
    expect(authorize.hostname).toBe('accounts.google.com');
    expect(authorize.searchParams.get('redirect_uri')).toBe(
      googleRedirectUri(w.env)
    );
  }
);
