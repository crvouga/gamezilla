import { afterEach, describe, expect, test } from 'bun:test';
import { LIVE_ONLINE_WINDOW_MS } from '@libs/observatory-shared-ts/live-session';
import type { OnlineNowResult } from '@libs/observatory-shared-ts/online-now-query';
import { onlineNow } from '@libs/observatory-shared-ts/online-now-query';
import { OBSERVATORY_SUB } from '@libs/observatory-shared-ts/sub';
import { openObservatoryEngine } from './observatory-engine';
import { testPopulation } from './observatory-fixture';

type Engine = Awaited<ReturnType<typeof openObservatoryEngine>>;

let engine: Engine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

const BROWSING = { place: 'spaces', activity: 'browsing', game: null } as const;

async function openWithTwoOnline() {
  const population = testPopulation();
  engine = await openObservatoryEngine({
    caller: 'granted',
    population: population.port,
  });
  const person = { accountId: 'acc-bob', deviceId: 'dev-bob' };
  const bot = { accountId: 'acc-cedar', deviceId: 'dev-cedar' };
  population.syntheticUsers.set(bot.accountId, {
    id: 'syn-cedar',
    paused: false,
  });
  await engine.live.heartbeat(person, BROWSING);
  await engine.live.heartbeat(bot, {
    place: 'space',
    activity: 'playing',
    game: 'Connect Four',
  });
  return { engine, person, bot };
}

async function entriesFor(filter: 'everyone' | 'people' | 'synthetic') {
  const response = await engine!.ask(onlineNow.name, { filter });
  if (response.status !== 'ok' || !('result' in response))
    throw new Error(`online now answered ${response.status}`);
  return (response.result.value as OnlineNowResult).entries;
}

describe('observatory.onlineNow, whoever is online now', () => {
  test('the Synthetic Population, never the app, decides who is a Synthetic User', async () => {
    const { person, bot } = await openWithTwoOnline();
    const everyone = await entriesFor('everyone');
    expect(everyone.map((e) => [e.accountId, e.kind]).sort()).toEqual(
      [
        [person.accountId, 'person'],
        [bot.accountId, 'synthetic'],
      ].sort()
    );
    expect(everyone.find((e) => e.kind === 'synthetic')).toMatchObject({
      syntheticUserId: 'syn-cedar',
      activity: 'playing',
      game: 'Connect Four',
    });
    expect((await entriesFor('people')).map((e) => e.accountId)).toEqual([
      person.accountId,
    ]);
    expect((await entriesFor('synthetic')).map((e) => e.accountId)).toEqual([
      bot.accountId,
    ]);
  });

  test('closing the app or going quiet ends being online now', async () => {
    const { person, bot } = await openWithTwoOnline();
    await engine!.live.end(person);
    expect((await entriesFor('everyone')).map((e) => e.accountId)).toEqual([
      bot.accountId,
    ]);
    engine!.clock.advance(LIVE_ONLINE_WINDOW_MS + 1);
    expect(await entriesFor('everyone')).toEqual([]);
  });

  test('a read is answered from the same server clock the engine injects, never the wall', async () => {
    await openWithTwoOnline();
    const before = await engine!.ask(onlineNow.name, { filter: 'everyone' });
    engine!.clock.advance(LIVE_ONLINE_WINDOW_MS - 1);
    const stillThere = await entriesFor('everyone');
    expect(before.status).toBe('ok');
    expect(stillThere).toHaveLength(2);
  });

  test('the answer declares the tables it read, so presence changes wake it', async () => {
    await openWithTwoOnline();
    const response = await engine!.ask(onlineNow.name, { filter: 'everyone' });
    if (response.status !== 'ok' || !('result' in response))
      throw new Error('no answer');
    expect(response.result.sources).toContain('population_live_sessions');
    expect(response.result.sources).not.toContain('observatory:frame');
  });

  test('a filter the contract does not know is refused', async () => {
    await openWithTwoOnline();
    expect(
      (await engine!.ask(onlineNow.name, { filter: 'nobody' })).status
    ).toBe('denied');
  });

  test('the sub registers the query so the engine serves it', () => {
    expect(OBSERVATORY_SUB.queries).toContain(onlineNow);
  });
});
