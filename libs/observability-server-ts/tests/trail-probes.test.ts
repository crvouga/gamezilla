import { expect, test } from 'bun:test';
import {
  backgroundWork,
  newestTrailAgeMs,
  signedInRequests,
  unownedTrailRecords,
} from '@libs/observability-server-ts/trail-probes';
import { asks, trailEvent, workersLogs } from './workers-logs-fake';

const NOW = Date.parse('2026-10-21T08:00:00.000Z');
const WINDOW = { nowMs: NOW, lookbackMs: 10 * 60_000 };
const access = (http: ReturnType<typeof workersLogs>) => ({
  http,
  accountId: 'account',
  token: 'read',
  service: 'worker',
});

test('the trail is as old as the newest record of the environment', async () => {
  const http = workersLogs(() => ({
    events: [
      trailEvent(NOW - 90_000, { trail: 'outbox.drain' }),
      trailEvent(NOW - 30_000, { trail: 'outbox.drain' }),
    ],
  }));
  expect(
    await newestTrailAgeMs(access(http), {
      ...WINDOW,
      environment: 'prd',
      name: 'outbox.drain',
    })
  ).toBe(30_000);
  const query = http.queries[0];
  expect(query?.timeframe).toEqual({ from: NOW - 10 * 60_000, to: NOW });
  expect(query && asks(query, 'trail', 'outbox.drain')).toBe(true);
  expect(query && asks(query, 'environment', 'prd')).toBe(true);
  expect(query && asks(query, '$metadata.service', 'worker')).toBe(true);
});

test('a trail with nothing in the window has no age, never a fresh one', async () => {
  const http = workersLogs(() => ({ events: [] }));
  expect(
    await newestTrailAgeMs(access(http), { ...WINDOW, environment: 'prd' })
  ).toBeNull();
});

test('an unreadable trail is an error, not an empty one', async () => {
  const http = workersLogs(() => ({ status: 401 }));
  await expect(
    newestTrailAgeMs(access(http), { ...WINDOW, environment: 'prd' })
  ).rejects.toThrow('HTTP 401');
});

// regression: browser-traces-claim-their-own-environment
// regression: unowned-trail-environment-hides-emitter
// regression: unowned-trail-environment-wrong-root
test('records under an environment no deployment owns are named with what wrote them', async () => {
  const http = workersLogs(() => ({
    events: [
      trailEvent(NOW - 1_000, {
        trail: 'child.work',
        environment: 'local',
        traceId: 'trace',
      }),
    ],
  }));
  expect(
    await unownedTrailRecords(access(http), {
      ...WINDOW,
      deployed: ['dev', 'prd'],
    })
  ).toEqual([
    {
      environment: 'local',
      trail: 'child.work',
      traceId: 'trace',
      version: 'build123',
    },
  ]);
  const excluded = http.queries[0]?.filters.find(
    (filter) => 'key' in filter && filter.key === 'environment'
  );
  expect(excluded).toMatchObject({
    operation: 'not_in',
    value: 'dev,prd,health-probe',
  });
});

test('requests that need an account but name none are counted', async () => {
  const http = workersLogs((query) => ({
    count: asks(query, 'userId') ? 3 : 5,
  }));
  expect(
    await signedInRequests(access(http), { ...WINDOW, environment: 'prd' })
  ).toEqual({ answered: 5, nameless: 2 });
  expect(http.queries.every((query) => asks(query, 'statusCode', 200))).toBe(
    true
  );
});

// regression: outbox-failed-consumer-aborts-whole-drain
test('a drain that mostly fails is counted, so it cannot hide behind quiet traffic', async () => {
  const http = workersLogs((query) => ({
    count: asks(query, 'status', 'error') ? 2 : 3,
  }));
  expect(
    await backgroundWork(access(http), { ...WINDOW, environment: 'prd' })
  ).toEqual({ runs: 3, failed: 2 });
});
