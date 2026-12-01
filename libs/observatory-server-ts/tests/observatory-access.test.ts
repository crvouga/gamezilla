import { afterEach, expect, test } from 'bun:test';
import { liveSession } from '@libs/observatory-shared-ts/live-session-query';
import { watchLiveSession } from '@libs/observatory-shared-ts/observatory-operations';
import { onlineNow } from '@libs/observatory-shared-ts/online-now-query';
import { MUTATION_ACTIONS } from '@libs/permissions-shared-ts/mutation-actions';
import {
  type AppPermission,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import { type Caller, openObservatoryEngine } from './observatory-engine';
import { testPopulation } from './observatory-fixture';

type Engine = Awaited<ReturnType<typeof openObservatoryEngine>>;

let engine: Engine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

const SESSION = '5b0e7c2a-0000-4000-8000-0000000000a1';

async function asked(
  caller: Caller,
  permissions: readonly AppPermission[] | undefined,
  read: { readonly name: string; readonly params: unknown }
) {
  const population = testPopulation();
  const reads: string[] = [];
  engine = await openObservatoryEngine({
    caller,
    ...(permissions === undefined ? {} : { permissions }),
    population: {
      ...population.port,
      syntheticUsersOf: async (tx, ids) => {
        reads.push('population');
        return population.port.syntheticUsersOf(tx, ids);
      },
    },
  });
  await engine.live.heartbeat(
    { accountId: 'acc-bob', deviceId: 'dev-bob' },
    { place: 'spaces', activity: 'browsing', game: null }
  );
  const response = await engine.ask(read.name, read.params);
  return { status: response.status, reads };
}

const ONLINE = { name: onlineNow.name, params: { filter: 'everyone' } };
const WATCHED = { name: liveSession.name, params: { sessionId: SESSION } };

test.each([
  ['an account without the permission', 'denied', undefined],
  ['an anonymous device', 'anonymous', undefined],
  ['an operator who may only watch', 'granted', [PERMISSION.observatoryWatch]],
] as const)(
  '%s is denied online now before anything is read',
  async (_who, caller, permissions) => {
    const result = await asked(caller, permissions, ONLINE);
    expect(result.status).toBe('denied');
    expect(result.reads).toEqual([]);
  }
);

test.each([
  ['an account without the permission', 'denied', undefined],
  ['an anonymous device', 'anonymous', undefined],
  ['an operator who may only view', 'granted', [PERMISSION.observatoryView]],
] as const)(
  '%s is denied a live session before anything is read',
  async (_who, caller, permissions) => {
    const result = await asked(caller, permissions, WATCHED);
    expect(result.status).toBe('denied');
    expect(result.reads).toEqual([]);
  }
);

test('an operator with the view permission is answered', async () => {
  const result = await asked('granted', [PERMISSION.observatoryView], ONLINE);
  expect(result.status).toBe('ok');
});

test('watching is declared as the capability to watch someone live', () => {
  expect(MUTATION_ACTIONS[watchLiveSession.name]).toBe(
    PERMISSION.observatoryWatch
  );
});
