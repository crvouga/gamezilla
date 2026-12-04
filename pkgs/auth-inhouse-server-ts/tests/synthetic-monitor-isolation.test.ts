import { expect, test } from 'bun:test';
import { isSyntheticMonitor } from '@pkgs/auth-inhouse-server-ts/synthetic-monitor';
import { requestSyntheticMonitorSignIn } from '@pkgs/auth-inhouse-shared-ts/synthetic-monitor';
import { sessionUserIdOf } from './json-body';
import {
  API,
  boot,
  CALLBACK,
  exchange,
  monitorUserRows,
  PREFIX,
  TOKEN,
} from './synthetic-monitor-fixture';

// regression: synthetic-monitor-ratings-leak-between-journeys
test('consecutive multiplayer journeys get disjoint pairs of monitoring accounts', async () => {
  const booted = await boot(TOKEN);
  const ids = new Set<string>();
  for (const peer of [false, true, false, true]) {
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
    expect(isSyntheticMonitor(userId)).toBe(true);
    ids.add(userId);
  }
  expect(ids.size).toBe(4);
  expect(await monitorUserRows(booted)).toBe(4);
});
