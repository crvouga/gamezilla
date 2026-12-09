import type { GameDefinition } from '@libs/spaces-shared-ts/game';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { createGameSessionAvailabilityChange } from './game-session-availability';
import { gameSessionCmdNs, gameSessionEvtNs } from './game-session-commands';
import { gameSessionCommitmentAudience } from './game-session-commitments';
import {
  gameSessionEffects,
  localGameSessionEffects,
} from './game-session-effects';
import { gameSessionFeedProjector } from './game-session-feed';
import { gameSessionHandsAudience } from './game-session-hands';
import { prepareLocalGameSessionCommand } from './game-session-local';
import { gameSessionCommandPermission } from './game-session-permissions';
import {
  createGameSessionCommandRouter,
  gameSessionEventReducer,
  gameSessionInitialAttrs,
} from './game-session-router';
import { gameSessionSetupAudience } from './game-session-setup';
import { reactGameSessionToSpaceEvent } from './game-session-space-events';
import { gameSessionStandInEffects } from './game-session-stand-in';
import { GameSessionsAttr } from './game-session-state';

export function withGameSessions(
  game: GameDefinition,
  rules: TurnGames
): GameDefinition {
  const privately = rules.games.some(
    (g) =>
      g.rules.setup !== undefined ||
      rules.turnsForPosition(g.rules.initial())?.hands !== undefined
  );
  return {
    ...game,
    ...(privately
      ? {
          audience: (event) =>
            gameSessionSetupAudience(event) ??
            gameSessionHandsAudience(event) ??
            gameSessionCommitmentAudience(event),
        }
      : {}),
    availabilityChange: createGameSessionAvailabilityChange(rules),
    prepareLocalCommand: (state, payload, at, random) =>
      prepareLocalGameSessionCommand(state, payload, { at, random }, rules),
    recoverLocalEffects: (state) =>
      localGameSessionEffects(GameSessionsAttr.from(state).current, rules),
    recoverEffects: (state) => [
      ...game.recoverEffects(state),
      ...gameSessionEffects(GameSessionsAttr.from(state).current, rules),
      ...gameSessionStandInEffects(
        state,
        GameSessionsAttr.from(state).current,
        rules
      ),
    ],
    reactToSpaceEvent: (state, ctx, event) =>
      reactGameSessionToSpaceEvent(state, ctx, event, rules),
    holdsSpace: (state) => {
      const game = GameSessionsAttr.from(state).current;
      return game?.status === 'active' ? game.mode : null;
    },
    permissionForCommand: gameSessionCommandPermission,
    feed: gameSessionFeedProjector,
    commandRouters: [
      ...game.commandRouters,
      {
        namespace: gameSessionCmdNs,
        router: createGameSessionCommandRouter(rules),
      },
    ],
    eventRouters: [
      ...game.eventRouters,
      { namespace: gameSessionEvtNs, router: gameSessionEventReducer },
    ],
    initialState: () => ({
      ...game.initialState?.(),
      ...gameSessionInitialAttrs(),
    }),
  };
}
