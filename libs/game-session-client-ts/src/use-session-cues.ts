import { gameSessionWinners } from '@libs/game-session-shared-ts/game-session-outcome';
import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import {
  type GameCueEnding,
  type GameCueMoment,
  type GameCuePhase,
  IDLE_MOMENT,
} from '@pkgs/turn-game-client-ts/game-cue-moments';
import { useGameCues } from '@pkgs/turn-game-client-ts/use-game-cues';
import type { GameArrival } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { useCoachCue } from '@pkgs/ui-root-client-ts/coach-voice';
import { type Accessor, createEffect, createMemo, untrack } from 'solid-js';
import { gameSessionDrawToAnswer } from './game-frame-play';
import { awayOpponent } from './use-frame-play';
import type { GameSessionScreenModel } from './use-game-session-screen';

export type SessionFacts = {
  readonly game: GameSession | null;
  readonly side: GameSide | null;
  readonly simulationPosition: string | null;
  readonly drawToAnswer: boolean;
  readonly opponentAway: boolean;
  readonly watchers: number;
};

const PHASES: Readonly<Record<GameSession['status'], GameCuePhase>> = {
  configuring: 'preparing',
  active: 'playing',
  completed: 'over',
  cancelled: 'idle',
};

function lossEnding(outcome: string): GameCueEnding {
  if (outcome.endsWith('by resignation')) return 'resign';
  return outcome.endsWith('on time') ? 'time-expired' : 'lose';
}

export function sessionEnding(
  game: GameSession,
  side: GameSide | null
): GameCueEnding | null {
  if (game.status !== 'completed') return null;
  if (side === null) return 'game-end';
  if (game.outcome === 'draw') return 'draw';
  const winners = gameSessionWinners(game);
  if (winners.length === 0) return 'game-end';
  return winners.includes(side) ? 'win' : lossEnding(game.outcome);
}

function viewerToMove(
  game: GameSession,
  side: GameSide | null,
  simulated: boolean
): boolean | null {
  const alone = game.sides.some((seat) => game[seat].kind === 'local');
  if (game.status !== 'active' || side === null || simulated || alone)
    return null;
  return game.awaiting.length > 0
    ? game.awaiting.includes(side)
    : game.turn === side;
}

export function sessionMoment(facts: SessionFacts): GameCueMoment {
  const game = facts.game;
  if (game === null) return IDLE_MOMENT;
  const simulated = facts.simulationPosition !== null;
  return {
    gameId: game.id,
    phase: PHASES[game.status],
    position: facts.simulationPosition ?? game.fen,
    action: simulated ? null : (game.moves.at(-1)?.uci ?? null),
    watching: facts.side === null,
    viewerToMove: viewerToMove(game, facts.side, simulated),
    ending: sessionEnding(game, facts.side),
    drawOffered: facts.drawToAnswer,
    rematchOffered: false,
    opponentAway: facts.opponentAway,
    watchers: facts.watchers,
  };
}

function outcomeCue(ending: GameCueEnding | null) {
  if (ending === 'time-expired') return 'timeout';
  if (ending === 'resign') return 'lose';
  if (ending === 'game-end' || !ending) return 'finish';
  return ending;
}

export function useSessionCues(
  model: GameSessionScreenModel,
  watchers: Accessor<number>
): Accessor<GameArrival | null> {
  const say = useCoachCue(() => model.current()?.id ?? '');
  createEffect(model.current, (game, before) => {
    if (!game || game.id !== before?.id || untrack(model.mySide) === null)
      return;
    if (before.status === 'configuring' && game.status === 'active')
      say('start');
    if (before.status === 'active' && game.status === 'completed') {
      say(outcomeCue(sessionEnding(game, untrack(model.mySide))));
    }
  });
  return useGameCues(
    createMemo(() =>
      sessionMoment({
        game: model.current(),
        side: model.mySide(),
        simulationPosition: model.simulation.active()
          ? model.simulation.position()
          : null,
        drawToAnswer: gameSessionDrawToAnswer(model),
        opponentAway: awayOpponent(model) !== null,
        watchers: watchers(),
      })
    )
  );
}
