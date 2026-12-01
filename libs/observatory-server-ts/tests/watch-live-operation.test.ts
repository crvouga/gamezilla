import { afterEach, describe, expect, test } from 'bun:test';
import {
  LIVE_FRAME_MAX_CHARS,
  LIVE_WATCH_LEASE_MS,
} from '@libs/observatory-shared-ts/live-session';
import {
  type LiveSessionResult,
  liveSession,
} from '@libs/observatory-shared-ts/live-session-query';
import {
  type AppPermission,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type Caller,
  OPERATOR,
  openObservatoryEngine,
} from './observatory-engine';
import { testPopulation } from './observatory-fixture';

type Engine = Awaited<ReturnType<typeof openObservatoryEngine>>;

let engine: Engine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

const BROWSING = { place: 'spaces', activity: 'browsing', game: null } as const;
const BOB = { accountId: 'acc-bob', deviceId: 'dev-bob' };
const FRAME = { html: '<body><p>Spaces</p></body>', capturedAtMs: 1 };

async function openWatching(
  caller: Caller = 'granted',
  permissions?: readonly AppPermission[]
) {
  const population = testPopulation();
  engine = await openObservatoryEngine({
    caller,
    ...(permissions === undefined ? {} : { permissions }),
    population: population.port,
  });
  await engine.live.heartbeat(BOB, BROWSING);
  const rows = await engine.db.query(
    sql<{ id: string }>`SELECT id FROM population_live_sessions`
  );
  return { population, sessionId: rows[0]!.id };
}

async function watch(sessionId: string) {
  const submitted = await engine!.submit(sessionId);
  await engine!.settle();
  return {
    ...submitted,
    outcome:
      submitted.refused === null
        ? await engine!.outcomeOf(submitted.mutationId)
        : null,
  };
}

async function sessionRead(sessionId: string): Promise<LiveSessionResult> {
  const response = await engine!.ask(liveSession.name, { sessionId });
  if (response.status !== 'ok' || !('result' in response))
    throw new Error(`live session answered ${response.status}`);
  return response.result.value as LiveSessionResult;
}

describe('observatory.watchLiveSession, an authorized operator watches someone online now', () => {
  test('watching starts the lease, the app is told, and the watch is recorded once', async () => {
    const { population, sessionId } = await openWatching();
    const first = await watch(sessionId);
    expect(first.outcome).toEqual({
      phase: 'succeeded',
      result: { online: true },
    });
    expect(await engine!.live.heartbeat(BOB, BROWSING)).toEqual({
      watched: true,
    });
    await watch(sessionId);
    expect(population.watchesStarted()).toEqual([
      { actorId: OPERATOR, sessionId, watchedAccountId: BOB.accountId },
    ]);
  });

  test('an app sends its screen only while watched, and the screen is read back', async () => {
    const { sessionId } = await openWatching();
    expect(await engine!.live.frame(BOB, FRAME)).toBe(false);
    expect(await sessionRead(sessionId)).toMatchObject({
      online: true,
      frame: null,
    });
    await watch(sessionId);
    expect(await engine!.live.frame(BOB, FRAME)).toBe(true);
    expect(await sessionRead(sessionId)).toMatchObject({
      online: true,
      entry: { username: '', kind: 'person', accountId: BOB.accountId },
      frame: { html: FRAME.html },
    });
    engine!.clock.advance(LIVE_WATCH_LEASE_MS + 1);
    expect(await engine!.live.frame(BOB, FRAME)).toBe(false);
  });

  test('renewing the watch keeps the lease without recording another start', async () => {
    const { population, sessionId } = await openWatching();
    await watch(sessionId);
    engine!.clock.advance(LIVE_WATCH_LEASE_MS / 3);
    await engine!.live.heartbeat(BOB, BROWSING);
    await watch(sessionId);
    engine!.clock.advance(LIVE_WATCH_LEASE_MS / 3);
    expect(await engine!.live.frame(BOB, FRAME)).toBe(true);
    expect(population.watchesStarted()).toHaveLength(1);
  });

  test('watching someone who is no longer online now says so and records nothing', async () => {
    const { population, sessionId } = await openWatching();
    await engine!.live.end(BOB);
    const result = await watch(sessionId);
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { online: false },
    });
    expect(await sessionRead(sessionId)).toEqual({ online: false });
    expect(population.watchesStarted()).toEqual([]);
  });

  test('a screen too large to answer is withheld rather than failing the read', async () => {
    const { sessionId } = await openWatching();
    await watch(sessionId);
    const huge = { html: 'x'.repeat(LIVE_FRAME_MAX_CHARS), capturedAtMs: 2 };
    expect(await engine!.live.frame(BOB, huge)).toBe(true);
    expect(await sessionRead(sessionId)).toMatchObject({
      online: true,
      frame: null,
    });
  });

  test('a malformed session is refused before anything is accepted', async () => {
    await openWatching();
    const result = await engine!.submit('not-a-session');
    expect(result.refused?.code).toBe('INVALID_ARGS');
  });
});

describe('observatory.watchLiveSession, anyone else', () => {
  test.each(['denied', 'anonymous'] as const)(
    'a %s caller is refused at acceptance: nothing is watched, recorded or told',
    async (caller) => {
      const { population, sessionId } = await openWatching(caller);
      const result = await watch(sessionId);
      expect(result.refused).not.toBeNull();
      expect(result.outcome).toBeNull();
      expect(await engine!.live.heartbeat(BOB, BROWSING)).toEqual({
        watched: false,
      });
      expect(population.watchesStarted()).toEqual([]);
    }
  );
});

test('an operator who may only view the list cannot start a watch', async () => {
  const { population, sessionId } = await openWatching('granted', [
    PERMISSION.observatoryView,
  ]);
  const result = await watch(sessionId);
  expect(result.refused).not.toBeNull();
  expect(await engine!.live.heartbeat(BOB, BROWSING)).toEqual({
    watched: false,
  });
  expect(population.watchesStarted()).toEqual([]);
});
