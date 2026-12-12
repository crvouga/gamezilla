import { expect, test } from 'bun:test';
import { waitingSearchCount } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { seekGameOpponent } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import {
  goBackInGame,
  openGameChoice,
  pickGame,
} from '@libs/game-session-harness-ts/game-navigation';
import { operateGameSession } from '@libs/game-session-harness-ts/game-session-controls';
import { gameSessionScreen } from '@libs/game-session-harness-ts/game-session-places';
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

async function screenBecomes(s: World, screen: 'setup' | 'play') {
  return s.until((world) => gameSessionScreen(world, 'alice'), {
    pred: (shown) => shown === screen,
  });
}

async function leaveAndReturn(s: World, screen: string) {
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
  await s.apply(openGameChoice, 'alice', screen);
}

async function resignBotGame(s: World) {
  await s.apply(tap, 'game-session-start');
  await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (view) => view.current?.status === 'active',
  });
  await screenBecomes(s, 'play');
  await s.apply(operateGameSession, 'alice', { operation: 'resign' });
  await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (view) => view.current?.status === 'completed',
  });
}

test('Play Bots runs main, Setup and Play in one line, Back retracing it', async () => {
  await using s = await openMode('vs-bot');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  expect(await screenBecomes(s, 'setup')).toBe('setup');
  await resignBotGame(s);
  expect(await screenBecomes(s, 'play')).toBe('play');
  await ui.get('game-session-result-headline').expect.visible();
  await s.apply(goBackInGame, 'alice');
  expect(await screenBecomes(s, 'setup')).toBe('setup');
  await ui.get('game-session-start').expect.visible();
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
}, 120_000);

test('a bot game that ended is gone when Play Bots is opened again', async () => {
  await using s = await openMode('vs-bot');
  await resignBotGame(s);
  await s.apply(goBackInGame, 'alice');
  await screenBecomes(s, 'setup');
  await leaveAndReturn(s, 'vs-bot');
  expect(await screenBecomes(s, 'setup')).toBe('setup');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui.get('game-session-start').expect.visible();
}, 120_000);

test('a friend game set up and left opens Play with friends on its start', async () => {
  await using s = await openMode('vs-human');
  await s.apply(tap, 'game-session-create');
  await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (view) => view.current?.status === 'configuring',
  });
  await leaveAndReturn(s, 'vs-human');
  await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (view) => view.current === null,
  });
  expect(await screenBecomes(s, 'setup')).toBe('setup');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui.get('game-session-create').expect.visible();
}, 120_000);

test('Find opponents runs main, Setup and Play in one line, Back stopping the search', async () => {
  await using s = await openConformanceHarness();
  await s.apply(seekGameOpponent, 'alice', 'chess');
  await s.until(waitingSearchCount, { pred: (waiting) => waiting === 1 });
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui.get('multiplayer-waiting').expect.visible();
  await s.apply(goBackInGame, 'alice');
  await ui.get('multiplayer-find').expect.visible();
  expect(
    await s.until(waitingSearchCount, { pred: (waiting) => waiting === 0 })
  ).toBe(0);
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
}, 120_000);

test('Solve puzzles goes choices, Setup, Play and back the same way', async () => {
  await using s = await openMode('puzzle');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui.get(Handles.chessPuzzleStart).expect.visible();
  await ui.get(Handles.chessPuzzleBoardFrame).expect.hidden();
  await s.apply(tap, Handles.chessPuzzleStart);
  await ui.get(Handles.chessPuzzleBoardFrame).expect.visible();
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.chessPuzzleStart).expect.visible();
  await ui.get(Handles.chessPuzzleBoardFrame).expect.hidden();
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
}, 120_000);
