import {
  VS_BOT_SCREEN,
  VS_HUMAN_SCREEN,
} from '@libs/game-session-shared-ts/game-session-state';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { gameTile } from '@libs/harness-ts/game-tiles';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront, visible } from '@libs/harness-ts/observations';
import { dismissGameResult } from '@libs/spaces-harness-ts/space-bar-gestures';
import { SPACE_WAIT_MS, waitForOneOf } from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { showGameSessionHome } from './game-session-places';

const GAME_CHOICES = Handles.gameChoices;

export type SpaceView = 'choice' | 'game' | 'host offline' | 'elsewhere';

export async function readSpaceView(
  s: ProductHarness,
  actor: string,
  gameId: string
): Promise<SpaceView> {
  await bringToFront(s, actor);
  if (await visible(s, actor, [Handles.spaceHostOffline]))
    return 'host offline';
  if (await visible(s, actor, [GAME_CHOICES])) return 'game';
  if (await visible(s, actor, [gameTile(s, gameId)])) return 'choice';
  return 'elsewhere';
}

export function hostChoosesGameShown(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return visible(s, actor, [Handles.spaceHostChoosesGame]);
}

export function pickGameOffered(
  s: ProductHarness,
  actor: string,
  gameId: string
): Promise<boolean> {
  return visible(s, actor, [gameTile(s, gameId)]);
}

export function goBackToGameChoiceOffered(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return visible(s, actor, [GAME_CHOICES]);
}

const GAME_SESSION = 'game-session-content';

function spaceShown(
  s: ProductHarness,
  actor: string,
  gameId: string
): Promise<string> {
  return waitForOneOf(
    s,
    actor,
    [gameTile(s, gameId), GAME_CHOICES, GAME_SESSION],
    'the space view'
  );
}

const DEEPEST_SCREEN = 4;

async function backToGameChoices(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  for (let step = 0; step < DEEPEST_SCREEN; step += 1) {
    if (await ui.get(GAME_CHOICES).isVisible()) return true;
    if (await ui.get('game-back-stay').isVisible()) {
      await ui.get('game-back-stay').tap();
      return false;
    }
    const menu = await ui.get('multiplayer-open-commands').isVisible();
    if (menu || (await ui.get('multiplayer-browse-games').isVisible())) {
      if (menu) await ui.get('multiplayer-open-commands').tap();
      if (await ui.get('multiplayer-browse-games').isVisible()) {
        await ui.get('multiplayer-browse-games').tap();
        await s.session.waitForIdle();
        continue;
      }
    }
    if (await ui.get(GAME_SESSION).isVisible())
      await showGameSessionHome(s, actor);
    if (!(await ui.get(Handles.navBack).isVisible())) return false;
    await dismissGameResult(ui, SPACE_WAIT_MS);
    await ui.get(Handles.navBack).tap();
    await s.session.waitForIdle();
  }
  return ui.get(GAME_CHOICES).isVisible();
}

export const attemptPickGame = scenarioAction({
  name: 'attemptPickGame',
  act: async (s, actor: string, gameId: string) => {
    await bringToFront(s, actor);
    if ((await spaceShown(s, actor, gameId)) !== gameTile(s, gameId)) return;
    const ui = await actorUi(s, actor);
    await ui.get(gameTile(s, gameId)).tap({ timeoutMs: SPACE_WAIT_MS });
    await waitForOneOf(
      s,
      actor,
      [
        GAME_CHOICES,
        Handles.spaceHostChoosesGame,
        Handles.statusConnectionMissing,
      ],
      'the game, or why not'
    );
  },
});

export const attemptGoBackToGameChoice = scenarioAction({
  name: 'attemptGoBackToGameChoice',
  act: async (s, actor: string, gameId: string) => {
    await bringToFront(s, actor);
    const shown = await waitForOneOf(
      s,
      actor,
      [gameTile(s, gameId), GAME_CHOICES, GAME_SESSION, Handles.navBack],
      'the space view'
    );
    if (shown === gameTile(s, gameId)) return;
    if (!(await backToGameChoices(s, actor))) return;
    const ui = await actorUi(s, actor);
    await ui.get(Handles.navBack).tap();
    await waitForOneOf(
      s,
      actor,
      [
        gameTile(s, gameId),
        Handles.spaceHostChoosesGame,
        Handles.statusConnectionMissing,
      ],
      'the game choice, or why not'
    );
  },
});

/** The screens a game's choices can open, whichever the game offers. */
const GAME_CHOICE_SCREENS = [
  VS_BOT_SCREEN,
  VS_HUMAN_SCREEN,
  'puzzle',
  'multiplayer',
  'puzzle-library',
  'history',
  'settings',
] as const;

export function hostLeadsShown(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return visible(s, actor, [Handles.spaceHostLeads]);
}

export const attemptOpenGameChoice = scenarioAction({
  name: 'attemptOpenGameChoice',
  act: async (s, actor: string) => {
    await bringToFront(s, actor);
    const ui = await actorUi(s, actor);
    await ui.get(GAME_CHOICES).wait('visible', { timeoutMs: SPACE_WAIT_MS });
    for (const screen of GAME_CHOICE_SCREENS) {
      const choice = ui.get(Handles.gameChoice(screen));
      if (!(await choice.isVisible())) continue;
      await choice.tap();
      await s.session.waitForIdle();
      return;
    }
    throw new Error(`${actor} is offered none of the game's choices`);
  },
});

export const SPACE_GAME_CHOICE_ACTIONS = [
  attemptPickGame,
  attemptGoBackToGameChoice,
  attemptOpenGameChoice,
];
