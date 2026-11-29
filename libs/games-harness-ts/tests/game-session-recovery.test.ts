import { expect, test } from 'bun:test';
import {
  goBackInGame,
  openGameChoice,
  openGameSessions,
  switchSpaceGame,
} from '@libs/game-session-harness-ts/game-navigation';
import { operateGameSession } from '@libs/game-session-harness-ts/game-session-controls';
import {
  establishGameSession,
  returnToGameSessions,
} from '@libs/game-session-harness-ts/game-session-lineup';
import {
  gameSessionView,
  readGameSessionProbe,
} from '@libs/game-session-harness-ts/game-session-probe';
import { restartApp } from '@libs/harness-ts/actions';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { PONG_HARNESS_GAME } from '@libs/pong-harness-ts/pong-harness-game';
import { QUORIDOR_HARNESS_GAME } from '@libs/quoridor-harness-ts/quoridor-harness-game';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openConformanceHarness } from './conformance-world';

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
test('Pong opens the unfinished Quoridor setup, then starts a bot game once it is cancelled', async () => {
  await using s = await openConformanceHarness();
  await s.apply(establishGameSession, QUORIDOR_HARNESS_GAME.shared.id, {
    second: 'open',
    ready: false,
    active: false,
  });
  const original = await s.read(gameSessionView, 'alice');
  await s.apply(switchSpaceGame, 'alice', 'pong');
  const options = await s.read(async (world) => {
    const ui = await actorUi(world, 'alice');
    return {
      title: await ui.get('game-session-mode').text(),
      bot: await ui.get('play-bots-setup-seats').isVisible(),
    };
  });
  expect(options.title).toContain('Quoridor');
  expect(options.bot).toBe(false);
  expect((await s.read(gameSessionView, 'alice')).current).toEqual(
    original.current
  );
  const link = await s.read(readSpaceLink, 'alice');
  if (link === null) throw new Error('Alice has no space to reopen');
  await s.apply(restartApp, 'alice');
  await s.apply(returnToGameSessions, 'pong', 'alice', link);
  expect((await s.read(gameSessionView, 'alice')).current).toEqual(
    original.current
  );
  await s.apply(operateGameSession, 'alice', { operation: 'cancel' });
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

/** What `actor`'s screen says of the game it shows, around the board. */
async function shownGame(world: ProductHarness, actor: string) {
  const ui = await actorUi(world, actor);
  await bringToFront(world, actor);
  const why = ui.get('game-session-other-game');
  const bar = ui.get(Handles.spaceTitle);
  return {
    bar: (await bar.isVisible()) ? await bar.text() : null,
    why: (await why.isVisible()) ? await why.text() : null,
    result: await ui.get('game-session-outcome').isVisible(),
    status: (await readGameSessionProbe(world, actor))?.current?.status,
  };
}

// regression: game-session-named-by-opened-game
test('an unfinished Quoridor game opened under Pong is named, explained and finished as Quoridor for both people', async () => {
  await using s = await openConformanceHarness();
  await s.apply(establishGameSession, QUORIDOR_HARNESS_GAME.shared.id, {
    active: false,
  });
  await s.apply(switchSpaceGame, 'alice', 'pong');
  // Bob follows the host to Pong's table, which shows the Quoridor set-up.
  await s.apply(openGameSessions, 'bob', 'pong');
  const people = ['alice', 'bob'] as const;
  const setUp = [];
  for (const who of people) setUp.push(await s.read(shownGame, who));
  await s.apply(operateGameSession, 'alice', { operation: 'start' });
  const played = await s.read(gameSessionView, 'bob');
  const playing = await s.read(shownGame, 'bob');
  // regression: other-game-reason-covers-board
  // Nothing lies over the board for it: the reason waits in the game menu.
  const inMenu = await s.read(async (world) => {
    const ui = await actorUi(world, 'bob');
    await ui.get('game-session-commands').tap();
    const why = await ui.get('game-session-other-game').text();
    await ui.get('game-session-resume').tap();
    return why;
  });
  await s.apply(operateGameSession, 'alice', { operation: 'resign' });
  const over = [];
  for (const who of people)
    over.push(
      await s.until((world) => shownGame(world, who), {
        pred: (seen) => seen.status !== 'active',
      })
    );
  const why =
    'A game of Classic Quoridor is still being set up in this space. It has to be finished or cancelled before a game of Pong can start.';
  expect({
    setUp,
    board: QUORIDOR_HARNESS_GAME.shared.registration.rules.recognizes(
      played.displayFen
    ),
    playing,
    inMenu,
    over,
  }).toEqual({
    setUp: people.map(() => ({
      bar: 'Classic Quoridor',
      why,
      result: false,
      status: 'configuring',
    })),
    board: true,
    playing: {
      bar: 'Classic Quoridor',
      why: null,
      result: false,
      status: 'active',
    },
    inMenu:
      'A game of Classic Quoridor is still under way in this space. It has to be finished or cancelled before a game of Pong can start.',
    over: people.map(() => ({
      bar: 'Classic Quoridor',
      why: null,
      result: true,
      status: 'completed',
    })),
  });
}, 120_000);
