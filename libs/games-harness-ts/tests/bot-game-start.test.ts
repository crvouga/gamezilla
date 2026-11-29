import { expect, test } from 'bun:test';
import {
  goBackInGame,
  openGameChoice,
  pickGame,
} from '@libs/game-session-harness-ts/game-navigation';
import { operateGameSession } from '@libs/game-session-harness-ts/game-session-controls';
import { gameSessionView } from '@libs/game-session-harness-ts/game-session-probe';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openConformanceHarness } from './conformance-world';

const tap = scenarioAction({
  name: 'tapBotGameControl',
  act: async (s, handle: string) =>
    (await actorUi(s, 'alice')).get(handle).tap(),
});

/** A fresh guest hosts a space and opens `game`'s Play Bots. */
async function openPlayBots(game: string) {
  const s = await openConformanceHarness();
  try {
    await s.apply(createSpace, 'alice');
    await s.apply(pickGame, 'alice', game);
    await s.apply(openGameChoice, 'alice', 'vs-bot');
    return s;
  } catch (error) {
    await s[Symbol.asyncDispose]();
    throw error;
  }
}

type World = Awaited<ReturnType<typeof openPlayBots>>;

/** The game session under way, once the room has started it. */
async function underWay(s: World) {
  const seen = await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (view) => view.current?.status === 'active',
  });
  const game = seen.current;
  if (game === null) throw new Error('No game session is under way');
  return game;
}

// regression: bot-game-start-needs-six-taps
// Play Bots, then Start game: the creator and a bot in every other seat,
// whether the game is played by turns or deals hidden hands to four seats.
test.each(['chess', 'hearts'])(
  '%s against bots is under way one press after choosing Play Bots',
  async (id) => {
    await using s = await openPlayBots(id);
    const ui = await s.read((world) => actorUi(world, 'alice'));
    // Choosing Play Bots creates nothing: there is no set-up to leave behind.
    expect((await s.read(gameSessionView, 'alice')).current).toBeNull();
    expect(await ui.get('game-session-ready').isVisible()).toBe(false);
    await s.apply(tap, 'game-session-start');
    const game = await underWay(s);
    expect(game.mode).toBe('vs-bot');
    const kinds: string[] = game.sides.map((side) => game[side].kind);
    expect(kinds).toEqual(['person', ...game.sides.slice(1).map(() => 'bot')]);
    expect(game.ready).toContain('white');
  },
  120_000
);

test('the options open the set-up, where Start game is still one press', async () => {
  await using s = await openPlayBots('chess');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await s.apply(tap, 'game-session-create');
  // The bot, the clock and the sides are there to change before starting.
  await ui.get('play-bots-black-choices').expect.visible();
  await ui.get('play-bots-options').expect.visible();
  await ui
    .get('game-session-startable')
    .expect.text('Ready to start.', { exact: true });
  expect(await ui.get('game-session-ready').isVisible()).toBe(false);
  const setUp = (await s.read(gameSessionView, 'alice')).current;
  expect(setUp?.status).toBe('configuring');
  expect(setUp?.ready).toEqual([]);
  await s.apply(tap, 'game-session-start');
  const game = await underWay(s);
  expect(game.id).toBe(setUp?.id ?? '');
  expect(game.ready).toEqual(['white']);
}, 120_000);

test('a rematch and a new game are each one press from being played', async () => {
  await using s = await openPlayBots('chess');
  await s.apply(tap, 'game-session-start');
  const first = await underWay(s);
  await s.apply(operateGameSession, 'alice', { operation: 'resign' });
  await s.apply(tap, 'game-session-rematch');
  await s.apply(tap, 'game-session-start');
  const rematch = await underWay(s);
  expect(rematch.id).not.toBe(first.id);
  await s.apply(operateGameSession, 'alice', { operation: 'resign' });
  await s.apply(tap, 'game-session-new');
  await s.apply(tap, 'game-session-start');
  const next = await underWay(s);
  expect([first.id, rematch.id]).not.toContain(next.id);
  expect(next.black.kind).toBe('bot');
}, 120_000);

test('looking at Play Bots and going back leaves no set-up for the next game', async () => {
  await using s = await openPlayBots('chess');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui.get('game-session-start').expect.visible();
  // Back to chess's own choices, back to the games, then another game.
  await s.apply(goBackInGame, 'alice');
  await ui.get(Handles.gameChoices).expect.visible();
  await s.apply(goBackInGame, 'alice');
  await s.apply(pickGame, 'alice', 'connect-four');
  await s.apply(openGameChoice, 'alice', 'vs-bot');
  // Connect Four's own Play Bots, not a set-up carried over from chess.
  await ui.get('play-bots-mode').expect.text('Connect Four', { exact: false });
  await ui.get('game-session-start').expect.visible();
  expect(await ui.get('play-bots-setup-seats').isVisible()).toBe(false);
  const seen = await s.read(gameSessionView, 'alice');
  expect(seen.current).toBeNull();
  expect(seen.history).toEqual([]);
}, 120_000);

test('a game with a fleet to arrange opens its set-up before it can start', async () => {
  await using s = await openPlayBots('battleship');
  const ui = await s.read((world) => actorUi(world, 'alice'));
  await ui
    .get('game-session-create')
    .expect.text('Set up bot game', { exact: true });
  expect(await ui.get('game-session-start').isVisible()).toBe(false);
  expect((await s.read(gameSessionView, 'alice')).current).toBeNull();
}, 120_000);
