import { expect, test } from 'bun:test';
import {
  goBackInGame,
  openGameChoice,
  switchSpaceGame,
} from '@libs/game-session-harness-ts/game-navigation';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { gameSessionView } from '@libs/game-session-harness-ts/game-session-probe';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { PONG_HARNESS_GAME } from '@libs/pong-harness-ts/pong-harness-game';
import { QUORIDOR_HARNESS_GAME } from '@libs/quoridor-harness-ts/quoridor-harness-game';
import { openConformanceHarness } from './conformance-world';

const startBotGame = scenarioAction({
  name: 'startBotGameFromItsEntry',
  act: async (s) => {
    await (await actorUi(s, 'alice')).get('game-session-start').tap();
  },
});

const playBot = scenarioAction({
  name: 'playBotFromGameSessionSetup',
  act: async (s) => {
    const ui = await actorUi(s, 'alice');
    await Promise.resolve(goBackInGame.act(s, 'alice'));
    await Promise.resolve(openGameChoice.act(s, 'alice', 'vs-bot'));
    await ui.get('game-session-start').tap();
  },
});

// regression: game-session-hidden-by-game-choice
test('leaving the Quoridor setup for Pong leaves nothing to finish, so Pong starts a bot game at once', async () => {
  await using s = await openConformanceHarness();
  await s.apply(establishGameSession, QUORIDOR_HARNESS_GAME.shared.id, {
    second: 'open',
    ready: false,
    active: false,
  });
  const original = await s.read(gameSessionView, 'alice');
  await s.apply(switchSpaceGame, 'alice', 'pong');
  await s.apply(playBot);
  const pong = await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (seen) => seen.current?.status === 'active',
  });
  expect(pong.current?.black.kind).toBe('bot');
  expect(pong.current?.id).not.toBe(original.current?.id);
  expect(
    PONG_HARNESS_GAME.shared.registration.rules.recognizes(pong.displayFen)
  ).toBe(true);
}, 120_000);

const openChoice = (screen: 'vs-human' | 'vs-bot') =>
  scenarioAction({
    name: `openGameChoice-${screen}`,
    act: async (s) => {
      await Promise.resolve(openGameChoice.act(s, 'alice', screen));
    },
  });

// regression: play-friends-setup-leaks-into-bots
test('leaving a friend table cancels it, and Play Bots opens on its own entry with nothing of the table', async () => {
  await using s = await openConformanceHarness();
  await s.apply(establishGameSession, QUORIDOR_HARNESS_GAME.shared.id, {
    second: 'open',
    ready: false,
    active: false,
  });
  const table = await s.read(gameSessionView, 'alice');
  expect(table.current?.mode).toBe('vs-human');
  await s.apply(goBackInGame, 'alice');
  await s.apply(openChoice('vs-human'));
  const returned = await s.read(async (world) => {
    const ui = await actorUi(world, 'alice');
    return {
      friendEntry: await ui.get('play-friend-mode').isVisible(),
      friendTable: await ui.get('game-session-mode').isVisible(),
    };
  });
  expect(returned).toEqual({ friendEntry: true, friendTable: false });
  await s.apply(goBackInGame, 'alice');
  await s.apply(openChoice('vs-bot'));
  const shown = await s.read(async (world) => {
    const ui = await actorUi(world, 'alice');
    return {
      botEntry: await ui.get('play-bots-mode').isVisible(),
      friendTable: await ui.get('game-session-mode').isVisible(),
      friendEntry: await ui.get('play-friend-mode').isVisible(),
    };
  });
  expect(shown).toEqual({
    botEntry: true,
    friendTable: false,
    friendEntry: false,
  });
  await s.apply(startBotGame);
  const bots = await s.until((world) => gameSessionView(world, 'alice'), {
    pred: (seen) => seen.current?.status === 'active',
  });
  expect(bots.current?.mode).toBe('vs-bot');
  expect(bots.current?.id).not.toBe(table.current?.id);
  const left = bots.history.find((game) => game.id === table.current?.id);
  expect(left?.status).toBe('cancelled');
}, 120_000);
