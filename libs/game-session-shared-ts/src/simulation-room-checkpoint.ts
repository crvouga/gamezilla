import type { GameCommandContext } from '@libs/spaces-shared-ts/game';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  CancelScheduleEffect,
  ROOM_SCHEDULER_IDENTITY,
  ScheduleEffect,
} from '@pkgs/room-root-shared-ts/builtin';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import type {
  HandleResult,
  RoomEffect,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { SimulationResult } from '@pkgs/turn-game-shared-ts/game-simulation';
import { finishGameSession } from './game-session-play';
import { changedGameSessions, refuseGameSession } from './game-session-result';
import {
  type GameSession,
  type GameSessions,
  GameSessionsAttr,
} from './game-session-state';
import {
  simulationAbsenceWinner,
  simulationAwaitsAbsence,
} from './simulation-absence';
import { simulationCommandKey } from './simulation-command-state';
import {
  staleSimulationCheckpoint,
  validSimulationCheckpoint,
} from './simulation-session-checkpoint';
import {
  ExpireSimulation,
  SIMULATION_DISCONNECT_SCHEDULE,
  type SimulationCheckpoint,
  type SimulationExpiry,
} from './simulation-session-state';

export function simulationCustomEffects(
  game: GameSession | null
): readonly RoomEffect[] {
  const execution = game?.execution;
  return simulationAwaitsAbsence(execution)
    ? [
        ScheduleEffect({
          id: SIMULATION_DISCONNECT_SCHEDULE,
          at: execution.expiresAt,
          payload: ExpireSimulation({
            gameId: present(game, 'game').id,
            epoch: execution.epoch,
            expiresAt: execution.expiresAt,
          }),
        }),
      ]
    : [CancelScheduleEffect({ id: SIMULATION_DISCONNECT_SCHEDULE })];
}

function recordSimulationGames(
  games: GameSessions,
  ctx: GameCommandContext,
  rules: TurnGames
): HandleResult {
  const changed = changedGameSessions(games, ctx, rules);
  return changed.ok
    ? {
        ...changed,
        effects: [
          ...(changed.effects ?? []),
          ...simulationCustomEffects(games.current),
        ],
      }
    : changed;
}

function runningCheckpointGame(
  game: GameSession | null,
  checkpoint: SimulationCheckpoint
): GameSession | null {
  if (game === null || game.id !== checkpoint.gameId) return null;
  return game.status === 'active' ? game : null;
}

function decodedLiveState(
  game: GameSession,
  checkpoint: SimulationCheckpoint,
  rules: TurnGames
) {
  const simulation = rules.simulation(rules.forPosition(game.fen).id);
  const decoded = simulation?.codec.decode(checkpoint.position);
  if (
    simulation === undefined ||
    decoded == null ||
    !rules.forPosition(game.fen).recognizes(checkpoint.position)
  )
    return null;
  return { simulation, decoded };
}

function checkpointedGameSession(
  game: GameSession,
  checkpoint: SimulationCheckpoint,
  result: SimulationResult | null,
  ctx: GameCommandContext
): GameSession {
  const execution = {
    ...checkpoint.execution,
    phase:
      result === null ? checkpoint.execution.phase : ('completed' as const),
    expiresAt: result === null ? checkpoint.execution.expiresAt : null,
  };
  const recorded: GameSession = {
    ...game,
    fen: checkpoint.position,
    execution,
    revision: game.revision + 1,
  };
  if (result !== null)
    return finishGameSession(
      recorded,
      result.winner === 'draw'
        ? 'draw'
        : `${result.winner} wins by ${result.reason}`,
      ctx.ts
    );
  if (execution.phase === 'abandoned')
    return finishGameSession(recorded, 'cancelled', ctx.ts);
  return recorded;
}

export function checkpointRoomSimulation(
  state: RoomState,
  ctx: GameCommandContext,
  checkpoint: SimulationCheckpoint,
  rules: TurnGames
): HandleResult {
  if (ctx.identity !== ROOM_SERVICE_IDENTITY)
    return refuseGameSession('only the game authority records live state');
  const games = GameSessionsAttr.from(state);
  const game = runningCheckpointGame(games.current, checkpoint);
  if (game === null) return refuseGameSession('this game is no longer running');
  if (staleSimulationCheckpoint(game.execution, checkpoint))
    return recordSimulationGames(games, ctx, rules);
  if (!validSimulationCheckpoint(game.execution, checkpoint))
    return refuseGameSession('this live state belongs to an earlier game');
  const live = decodedLiveState(game, checkpoint, rules);
  if (live === null) return refuseGameSession('invalid live game state');
  if (
    simulationCommandKey(live.simulation, game.fen) !==
    simulationCommandKey(live.simulation, checkpoint.position)
  )
    return recordSimulationGames(games, ctx, rules);
  const result = live.simulation.result(live.decoded);
  if (result === null && checkpoint.execution.phase === 'completed')
    return refuseGameSession('the game has not finished');
  const next = checkpointedGameSession(game, checkpoint, result, ctx);
  return recordSimulationGames({ ...games, current: next }, ctx, rules);
}

function awaitedRoomExpiry(
  game: GameSession | null,
  expiry: SimulationExpiry,
  now: number
) {
  if (game === null) return null;
  const execution = game.execution;
  if (
    game.status !== 'active' ||
    execution === undefined ||
    game.id !== expiry.gameId ||
    execution.epoch !== expiry.epoch ||
    !simulationAwaitsAbsence(execution) ||
    execution.expiresAt !== expiry.expiresAt ||
    now < expiry.expiresAt
  )
    return null;
  return { game, execution };
}

export function expireRoomSimulation(
  state: RoomState,
  ctx: GameCommandContext,
  expiry: SimulationExpiry,
  rules: TurnGames
): HandleResult {
  if (ctx.identity !== ROOM_SCHEDULER_IDENTITY)
    return refuseGameSession(
      'only the game authority ends an interrupted game'
    );
  const games = GameSessionsAttr.from(state);
  const due = awaitedRoomExpiry(games.current, expiry, ctx.ts);
  if (due === null)
    return refuseGameSession('this interruption is no longer current');
  const { game, execution } = due;
  const winner = simulationAbsenceWinner(game.sides, execution.missing);
  const abandoned = winner === null;
  const outcome = abandoned
    ? 'cancelled'
    : `${winner} wins because the opponent stayed away`;
  const next = finishGameSession(
    {
      ...game,
      execution: {
        ...execution,
        phase: abandoned ? 'abandoned' : 'completed',
        expiresAt: null,
      },
    },
    outcome,
    ctx.ts
  );
  return recordSimulationGames({ ...games, current: next }, ctx, rules);
}
