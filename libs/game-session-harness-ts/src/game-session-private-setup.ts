import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { openGameSessionPlace } from './game-session-places';
import { readGameSessionProbe } from './game-session-probe';
import { gameSessionReference, sendGameSessionChoice } from './game-session-ui';
import type { TurnHarnessGame } from './harness-game';
import { turnHarnessGameAt } from './harness-game-of';
import { keepOwnPrivateSetup } from './own-private-setups';

export const GAME_SESSION_SETUP_BOARD = 'game-session-setup';

export const GAME_SESSION_SETUP_ROW = 'game-session-setup-open';

export async function openGameSessionSetupBoard(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return openGameSessionPlace(
    s,
    actor,
    GAME_SESSION_SETUP_ROW,
    GAME_SESSION_SETUP_BOARD
  );
}

export function anotherCompleteSetup(
  game: TurnHarnessGame,
  others: readonly (string | null)[]
): string {
  const setup = game.shared.turnGame.rules.setup;
  if (setup === undefined) throw new Error(`${game.label} has no setups`);
  for (let draw = 0; draw < 64; draw += 1) {
    const drawn = setup.random(() => (draw + 0.5) / 64);
    if (!others.includes(drawn)) return drawn;
  }
  throw new Error(`${game.label} draws no other setup`);
}

async function screenOf(s: ProductHarness, actor: string) {
  const probe = await readGameSessionProbe(s, actor);
  if (probe?.current == null)
    throw new Error(`${actor} sees no game session to set up`);
  return { probe, game: turnHarnessGameAt(s, probe.current.fen) };
}

async function boardTakesSetup(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const { probe } = await screenOf(s, actor);
  const game = probe.current;
  return (
    game !== null &&
    probe.connected &&
    game.status === 'configuring' &&
    probe.mySide !== null &&
    !game.ready.includes(probe.mySide) &&
    (await openGameSessionSetupBoard(s, actor))
  );
}

export const arrangeGameSessionPrivateSetup = scenarioAction({
  name: 'arrangeGameSessionPrivateSetup',
  act: async (s, actor: string, setup: string | null) => {
    keepOwnPrivateSetup(s, actor);
    if (setup === null) return;
    const { game } = await screenOf(s, actor);
    const arrange = game.shared.automation.turns.arrange;
    if (arrange === undefined)
      throw new Error(`${game.label} has no setup board gesture`);
    await bringToFront(s, actor);
    await openGameSessionSetupBoard(s, actor);
    await arrange(await actorUi(s, actor), GAME_SESSION_SETUP_BOARD, setup);
  },
});

export const changeGameSessionPrivateSetup = scenarioAction({
  name: 'changeGameSessionPrivateSetup',
  act: async (s, actor: string, setup: string) => {
    keepOwnPrivateSetup(s, actor);
    if (await boardTakesSetup(s, actor)) {
      const { game } = await screenOf(s, actor);
      const arrange = game.shared.automation.turns.arrange;
      if (arrange === undefined)
        throw new Error(`${game.label} has no setup board gesture`);
      await bringToFront(s, actor);
      await arrange(await actorUi(s, actor), GAME_SESSION_SETUP_BOARD, setup);
      return;
    }
    await sendGameSessionChoice(s, actor, {
      operation: 'ready',
      setup,
      ...(await gameSessionReference(s, actor)),
    });
  },
});

export type PrivateSetupShown = {
  readonly arranged: string | null;
  readonly own: string | null;
  readonly status: string | null;
};

export async function gameSessionPrivateSetupShown(
  s: ProductHarness,
  actor: string
): Promise<PrivateSetupShown> {
  const probe = await readGameSessionProbe(s, actor);
  const ui = await actorUi(s, actor);
  const board =
    (await ui.get(GAME_SESSION_SETUP_BOARD).isVisible()) ||
    (await ui.get(GAME_SESSION_SETUP_ROW).isVisible());
  const status = ui.get(`${GAME_SESSION_SETUP_BOARD}-status`);
  return {
    arranged: board ? (probe?.privateSetup?.arranged ?? null) : null,
    own: probe?.privateSetup?.own ?? null,
    status: (await status.isVisible()) ? ((await status.text()) ?? '') : null,
  };
}
