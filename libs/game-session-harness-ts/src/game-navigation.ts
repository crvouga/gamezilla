import { MULTIPLAYER_SCREEN } from '@libs/game-matchmaking-harness-ts/multiplayer-places';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { chooseGameMode, gameTile } from '@libs/harness-ts/game-tiles';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { closeGameSessionSheets } from './game-session-places';

export const SHARED_SCREEN_MARK = {
  'vs-human': 'game-session-content',
  'vs-bot': 'game-session-content',
  multiplayer: MULTIPLAYER_SCREEN,
  history: 'game-history-statistics',
} as const;

export type SharedGameScreen = keyof typeof SHARED_SCREEN_MARK;

export const SHARED_GAME_CHOICES: readonly SharedGameScreen[] = [
  'vs-human',
  'vs-bot',
  'multiplayer',
  'history',
];

export const pickGame = scenarioAction({
  name: 'pickGame',
  act: async (s, actor: string, gameId: string) => {
    const ui = await actorUi(s, actor);
    await bringToFront(s, actor);
    await ui.get(gameTile(s, gameId)).expect.visible();
    await ui.get(gameTile(s, gameId)).tap();
    await ui.get(Handles.gameChoices).expect.visible();
  },
});

export const openGameChoice = scenarioAction({
  name: 'openGameChoice',
  act: async (s, actor: string, screen: string) => {
    const ui = await actorUi(s, actor);
    await bringToFront(s, actor);
    await ui.get(Handles.gameChoice(screen)).expect.visible();
    await ui.get(Handles.gameChoice(screen)).tap();
  },
});

export const goBackInGame = scenarioAction({
  name: 'goBackInGame',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    await bringToFront(s, actor);
    const resultClose = ui.get('game-result-close');
    if (await resultClose.isVisible()) {
      await resultClose.tap();
      await resultClose.expect.hidden();
    }
    await ui.get(Handles.navBack).tap();
  },
});

export const goBackFromBoard = scenarioAction({
  name: 'goBackFromBoard',
  act: async (s, actor: string) => {
    await bringToFront(s, actor);
    await closeGameSessionSheets(s, actor);
    await (await actorUi(s, actor)).get(Handles.navBack).tap();
    await s.session.waitForIdle();
  },
});

export const PUZZLE_GAME_CHOICES = ['puzzle', 'stats'] as const;

export type GameChoiceScreen =
  | SharedGameScreen
  | (typeof PUZZLE_GAME_CHOICES)[number];

export async function offeredGameChoices(
  s: ProductHarness,
  actor: string
): Promise<readonly GameChoiceScreen[]> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const offered: GameChoiceScreen[] = [];
  for (const screen of [...SHARED_GAME_CHOICES, ...PUZZLE_GAME_CHOICES])
    if (await ui.get(Handles.gameChoice(screen)).isVisible())
      offered.push(screen);
  return offered;
}

export async function showsGameScreen(
  s: ProductHarness,
  actor: string,
  screen: SharedGameScreen | null
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  return ui
    .get(screen === null ? Handles.gameChoices : SHARED_SCREEN_MARK[screen])
    .isVisible();
}

type Node = ReturnType<Awaited<ReturnType<typeof actorUi>>['get']>;

async function tapWhileShown(node: Node): Promise<void> {
  try {
    await node.tap();
  } catch (error) {
    if (await node.isVisible()) throw error;
  }
}

export async function showGameSessions(
  s: ProductHarness,
  actor: string,
  gameId: string,
  mode: 'vs-human' | 'vs-bot' = 'vs-human'
): Promise<void> {
  const ui = await actorUi(s, actor);
  const content = ui.get(SHARED_SCREEN_MARK[mode]);
  await pollUntil(
    s,
    async () => {
      await bringToFront(s, actor);
      if (!(await content.isVisible())) {
        const choice = ui.get(Handles.gameChoice(mode));
        const tile = ui.get(gameTile(s, gameId));
        if (await choice.isVisible()) await tapWhileShown(choice);
        else if (await tile.isVisible()) await tapWhileShown(tile);
        if (!(await content.isVisible())) return null;
      }
      return (await chooseGameMode(ui, gameId)) ? null : true;
    },
    {
      maxMs: 15_000,
      stepMs: 1,
      actor,
      description: `${actor} reaches game sessions`,
    }
  );
}

export async function waitGameSessionAvailability(
  s: ProductHarness,
  actor: string,
  gameId: string
): Promise<'available' | 'host offline'> {
  const ui = await actorUi(s, actor);
  return pollUntil(
    s,
    async () => {
      if (await ui.get(Handles.spaceHostOffline).isVisible())
        return 'host offline';
      for (const handle of [
        gameTile(s, gameId),
        Handles.gameChoice('vs-human'),
        SHARED_SCREEN_MARK['vs-human'],
      ]) {
        if (await ui.get(handle).isVisible()) return 'available';
      }
      return null;
    },
    {
      maxMs: 15_000,
      stepMs: 1,
      description: 'space play choices or host availability',
    }
  );
}

export const openGameSessions = scenarioAction({
  name: 'openGameSessions',
  act: showGameSessions,
});

export const switchSpaceGame = scenarioAction({
  name: 'switchSpaceGame',
  act: async (s, host: string, gameId: string) => {
    const ui = await actorUi(s, host);
    await pollUntil(
      s,
      async () => {
        await bringToFront(s, host);
        if (await ui.get(gameTile(s, gameId)).isVisible()) return true;
        await ui.get(Handles.navBack).tap();
        return null;
      },
      {
        maxMs: 15_000,
        stepMs: 1,
        description: `${host} reaches the game choice`,
      }
    );
    await showGameSessions(s, host, gameId);
  },
});

export const answerGameBack = scenarioAction({
  name: 'answerGameBack',
  act: async (s, actor: string, answer: 'stay' | 'confirm') => {
    await (await actorUi(s, actor)).get(`game-back-${answer}`).tap();
    await s.session.waitForIdle();
  },
});

export async function gameBackOffered(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  if (!(await ui.get('game-back-stay').isVisible())) return null;
  return ui.get('game-back-confirm').text();
}

export const GAME_NAVIGATION_ACTIONS = [
  answerGameBack,
  pickGame,
  openGameChoice,
  goBackInGame,
  openGameSessions,
  switchSpaceGame,
];
