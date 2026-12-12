import { expect, test } from 'bun:test';
import { waitingSearchCount } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { seekGameOpponent } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import {
  goBackInGame,
  openGameChoice,
  pickGame,
} from '@libs/game-session-harness-ts/game-navigation';
import { operateGameSession } from '@libs/game-session-harness-ts/game-session-controls';
import { gameSessionPlace } from '@libs/game-session-harness-ts/game-session-places';
import { gameSessionView } from '@libs/game-session-harness-ts/game-session-probe';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { startSpace } from '@libs/spaces-harness-ts/space-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openConformanceHarness } from './conformance-world';

const tap = scenarioAction({
  name: 'tapModeControl',
  act: async (s, handle: string) =>
    (await actorUi(s, 'alice')).get(handle).tap(),
});

async function openMode(screen: string) {
  const s = await openConformanceHarness();
  try {
    await s.apply(startSpace, 'alice');
    await s.apply(pickGame, 'alice', 'chess');
    await s.apply(openGameChoice, 'alice', screen);
    return s;
  } catch (error) {
    await s[Symbol.asyncDispose]();
    throw error;
  }
}

type World = Awaited<ReturnType<typeof openMode>>;

async function placeBecomes(s: World, place: string) {
  return s.until((world) => gameSessionPlace(world, 'alice'), {
    pred: (shown) => shown === place,
  });
}

async function leaveAndReturn(s: World, screen: string) {
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
  await s.apply(openGameChoice, 'alice', screen);
}

test('a bot game that ended is gone when Play Bots is opened again', async () => {
  await using s = await openMode('vs-bot');
  await s.apply(tap, 'game-session-start');
  await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (view) => view.current?.status === 'active',
  });
  await s.apply(operateGameSession, 'alice', { operation: 'resign' });
  await placeBecomes(s, 'result');
  await leaveAndReturn(s, 'vs-bot');
  expect(await placeBecomes(s, 'home')).toBe('home');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui.get('game-session-start').expect.visible();
}, 120_000);

test('a friend game set up and left opens Play with friends on its start', async () => {
  await using s = await openMode('vs-human');
  await s.apply(tap, 'game-session-create');
  await placeBecomes(s, 'setup');
  await leaveAndReturn(s, 'vs-human');
  expect(await placeBecomes(s, 'home')).toBe('home');
}, 120_000);

test('going back from a search stops it', async () => {
  await using s = await openConformanceHarness();
  await s.apply(seekGameOpponent, 'alice', 'chess');
  await s.until(waitingSearchCount, { pred: (waiting) => waiting === 1 });
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
  expect(
    await s.until(waitingSearchCount, { pred: (waiting) => waiting === 0 })
  ).toBe(0);
}, 120_000);
