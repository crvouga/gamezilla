import { afterEach, describe, expect, test } from 'bun:test';
import {
  LIVE_FRAME_MAX_CHARS,
  LIVE_WATCH_LEASE_MS,
} from '@libs/observatory-shared-ts/live-session';
import {
  type LiveSessionResult,
  liveSession,
  liveSessionResultSchema,
} from '@libs/observatory-shared-ts/live-session-query';
import {
  type AppPermission,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type Caller,
  engineSlot,
  OPERATOR,
  okValue,
} from './observatory-engine';
import { testPopulation } from './observatory-fixture';

const slot = engineSlot();

afterEach(() => slot.disposeAll());

const BROWSING = { place: 'spaces', activity: 'browsing', game: null } as const;
const BOB = { accountId: 'acc-bob', deviceId: 'dev-bob' };
const FRAME = { html: '<body><p>Spaces</p></body>', capturedAtMs: 1 };

async function openWatching(
  caller: Caller = 'granted',
  permissions?: readonly AppPermission[]
) {
  const population = testPopulation();
  const engine = await slot.open({
    caller,
    ...(permissions === undefined ? {} : { permissions }),
    population: population.port,
  });
  await engine.live.heartbeat(BOB, BROWSING);
  const rows = await engine.db.query(
    sql<{ id: string }>`SELECT id FROM population_live_sessions`
  );
  const [row] = rows;
  if (row === undefined) throw new Error('the heartbeat opened no session');
  return { population, sessionId: row.id };
}

async function watch(sessionId: string) {
  const submitted = await slot.current().submit(sessionId);
  await slot.current().settle();
  return {
    ...submitted,
    outcome:
      submitted.refused === null
        ? await slot.current().outcomeOf(submitted.mutationId)
        : null,
  };
}

async function sessionRead(sessionId: string): Promise<LiveSessionResult> {
  const response = await slot.current().ask(liveSession.name, { sessionId });
  return liveSessionResultSchema.parse(okValue(response));
}

describe('observatory.watchLiveSession, an authorized operator watches someone online now', () => {
  test('watching starts the lease, the app is told, and the watch is recorded once', async () => {
    const { population, sessionId } = await openWatching();
    const first = await watch(sessionId);
    expect(first.outcome).toEqual({
      phase: 'succeeded',
      result: { online: true },
    });
    expect(await slot.current().live.heartbeat(BOB, BROWSING)).toEqual({
      watched: true,
    });
    await watch(sessionId);
    expect(population.watchesStarted()).toEqual([
      { actorId: OPERATOR, sessionId, watchedAccountId: BOB.accountId },
    ]);
  });

  test('an app sends its screen only while watched, and the screen is read back', async () => {
    const { sessionId } = await openWatching();
    expect(await slot.current().live.frame(BOB, FRAME)).toBe(false);
    expect(await sessionRead(sessionId)).toMatchObject({
      online: true,
      frame: null,
    });
    await watch(sessionId);
    expect(await slot.current().live.frame(BOB, FRAME)).toBe(true);
    expect(await sessionRead(sessionId)).toMatchObject({
      online: true,
      entry: { username: '', kind: 'person', accountId: BOB.accountId },
      frame: { html: FRAME.html },
    });
    slot.current().clock.advance(LIVE_WATCH_LEASE_MS + 1);
    expect(await slot.current().live.frame(BOB, FRAME)).toBe(false);
  });
});

describe('observatory.watchLiveSession, the lease and what is shown', () => {
  test('renewing the watch keeps the lease without recording another start', async () => {
    const { population, sessionId } = await openWatching();
    await watch(sessionId);
    slot.current().clock.advance(LIVE_WATCH_LEASE_MS / 3);
    await slot.current().live.heartbeat(BOB, BROWSING);
    await watch(sessionId);
    slot.current().clock.advance(LIVE_WATCH_LEASE_MS / 3);
    expect(await slot.current().live.frame(BOB, FRAME)).toBe(true);
    expect(population.watchesStarted()).toHaveLength(1);
  });

  test('watching someone who is no longer online now says so and records nothing', async () => {
    const { population, sessionId } = await openWatching();
    await slot.current().live.end(BOB);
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
    expect(await slot.current().live.frame(BOB, huge)).toBe(true);
    expect(await sessionRead(sessionId)).toMatchObject({
      online: true,
      frame: null,
    });
  });

  test('a malformed session is refused before anything is accepted', async () => {
    await openWatching();
    const result = await slot.current().submit('not-a-session');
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
      expect(await slot.current().live.heartbeat(BOB, BROWSING)).toEqual({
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
  expect(await slot.current().live.heartbeat(BOB, BROWSING)).toEqual({
    watched: false,
  });
  expect(population.watchesStarted()).toEqual([]);
});
