import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { awaitingSetups } from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerSideOf } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import {
  type GameCueEnding,
  type GameCueMoment,
  type GameCuePhase,
  IDLE_MOMENT,
} from '@pkgs/turn-game-client-ts/game-cue-moments';
import { useGameCues } from '@pkgs/turn-game-client-ts/use-game-cues';
import type { GameArrival } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createMemo } from 'solid-js';
import type { OwnBoard } from './use-own-board';

export type SimulationReport = {
  readonly gameId: string;
  readonly position: string | null;
};

export type MatchedFacts = {
  readonly game: MultiplayerGame;
  readonly myId: string;
  readonly lastAction: string | null;
  readonly simulationPosition: string | null;
};

function phaseOf(game: MultiplayerGame): GameCuePhase {
  if (game.outcome !== 'ongoing') return 'over';
  return awaitingSetups(game) ? 'preparing' : 'playing';
}

function lossEnding(reason: string | null): GameCueEnding {
  if (reason === 'resignation') return 'resign';
  return reason === 'timeout' ? 'time-expired' : 'lose';
}

export function matchedEnding(
  game: MultiplayerGame,
  side: GameSide | null
): GameCueEnding | null {
  if (game.outcome === 'ongoing' || game.outcome === 'aborted') return null;
  if (side === null) return 'game-end';
  if (game.outcome === 'draw') return 'draw';
  return game.outcome === side ? 'win' : lossEnding(game.reason);
}

function offeredToViewer(
  game: MultiplayerGame,
  myId: string,
  offer: string | null
): boolean {
  return (
    multiplayerSideOf(game, myId) !== null &&
    Boolean(offer) &&
    offer !== myId &&
    multiplayerSideOf(game, offer ?? '') !== null
  );
}

function viewerToMove(
  game: MultiplayerGame,
  myId: string,
  side: GameSide | null,
  simulated: boolean
): boolean | null {
  if (game.outcome !== 'ongoing' || side === null || simulated) return null;
  return game.turn === '' ? null : game.turn === myId;
}

export function matchedMoment(facts: MatchedFacts): GameCueMoment {
  const game = facts.game;
  const side = multiplayerSideOf(game, facts.myId);
  const simulated = facts.simulationPosition !== null;
  return {
    gameId: game.id,
    phase: phaseOf(game),
    position: facts.simulationPosition ?? game.fen,
    action: simulated ? null : facts.lastAction,
    watching: side === null,
    viewerToMove: viewerToMove(game, facts.myId, side, simulated),
    ending: matchedEnding(game, side),
    drawOffered:
      game.outcome === 'ongoing' &&
      offeredToViewer(game, facts.myId, game.draw_offer_by),
    rematchOffered: offeredToViewer(game, facts.myId, game.rematch_offer_by),
    opponentAway: false,
    watchers: 0,
  };
}

export function useMatchedCues(args: {
  readonly game: Accessor<MultiplayerGame | null>;
  readonly myId: Accessor<string>;
  readonly view: OwnBoard;
  readonly simulation: Accessor<SimulationReport | null>;
}): Accessor<GameArrival | null> {
  return useGameCues(
    createMemo(() => {
      const game = args.game();
      return game === null
        ? IDLE_MOMENT
        : matchedMoment({
            game,
            myId: args.myId(),
            lastAction: args.view.moves().at(-1)?.action ?? null,
            simulationPosition:
              args.simulation()?.gameId === game.id
                ? (args.simulation()?.position ?? null)
                : null,
          });
    })
  );
}
