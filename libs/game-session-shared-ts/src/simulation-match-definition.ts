import type {
  MultiplayerGame,
  MultiplayerOutcome,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  DecideMultiplayerGame,
  decideMatchIntent,
  multiplayerGameFromRoom,
} from '@libs/game-matchmaking-shared-ts/match-intent';
import {
  MATCH_GAME_KEY,
  type MatchRoomGame,
  MultiplayerGameChanged,
  matchRoomGame,
  matchRoomModule,
} from '@libs/game-matchmaking-shared-ts/match-room';
import {
  multiplayerOwner,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { RequestSimulationSnapshot } from '@libs/game-simulation-shared-ts/simulation-messages';
import type { Message } from '@pkgs/message-shared-ts/message';
import type {
  LiveRoomPorts,
  LiveRoomRuntime,
} from '@pkgs/room-root-shared-ts/runtime';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import type {
  HandleResult,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { GameSide, TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import {
  checkpointMatchSimulation,
  expireMatchSimulation,
  refuseMatchSimulation,
  simulationMatchEffects,
} from './simulation-match-checkpoint';
import { MatchSimulationControl } from './simulation-match-control';
import { SubmitMatchSimulationInput } from './simulation-match-input';
import { SessionSimulation } from './simulation-session-runtime';
import {
  CheckpointSimulation,
  ExpireSimulation,
} from './simulation-session-state';
import type { SimulationSessionView } from './simulation-session-view';
import {
  simulationFailed,
  simulationInputProcessingMeasures,
  simulationMeasures,
} from './simulation-telemetry';

function selectMatchSimulation(
  state: RoomState,
  rules: TurnGames
): SimulationSessionView | null {
  const game = matchRoomGame(state);
  if (game === null) return null;
  const simulation = rules.simulation(rules.forPosition(game.fen).id);
  if (simulation === undefined) return null;
  const roster = multiplayerGameFromRoom(game);
  return {
    id: game.id,
    active: game.outcome === 'ongoing',
    available: game.paused_at_ms === null,
    position: game.fen,
    simulation,
    execution: game.execution,
    controllers: new Map<GameSide, string>(
      multiplayerSides(roster).map((side) => [
        side,
        multiplayerOwner(roster, side),
      ])
    ),
    bots: [],
  };
}

function settledExecution(
  execution: SimulationExecution,
  outcome: MultiplayerOutcome
): SimulationExecution {
  if (outcome === 'ongoing') return execution;
  return {
    ...execution,
    phase: outcome === 'aborted' ? 'abandoned' : 'completed',
    expiresAt: null,
  };
}

function decidedMatchGame(current: MatchRoomGame, decided: MultiplayerGame) {
  const execution = current.execution;
  return {
    ...decided,
    revision: current.revision + 1,
    ...(execution === undefined
      ? {}
      : { execution: settledExecution(execution, decided.outcome) }),
  };
}

function decideLiveMatch(
  state: RoomState,
  message: ReturnType<typeof DecideMultiplayerGame>,
  rules: TurnGames,
  nowMs: number
): HandleResult {
  const current = matchRoomGame(state);
  if (current === null)
    return refuseMatchSimulation('this game is unavailable');
  const simulation = rules.simulation(rules.forPosition(current.fen).id);
  const decoded = simulation?.codec.decode(current.fen);
  if (simulation === undefined || decoded == null)
    return refuseMatchSimulation('this game has no live controls');
  const result = simulation.result(decoded);
  try {
    const decided = decideMatchIntent(
      multiplayerGameFromRoom(
        result === null
          ? current
          : { ...current, outcome: result.winner, reason: result.reason }
      ),
      result === null ? message.payload : { ...message.payload, kind: 'sync' },
      { started: current.execution?.started === true, nowMs, rules }
    );
    const next = decidedMatchGame(current, decided);
    return {
      ok: true,
      events: [MultiplayerGameChanged(next)],
      effects: simulationMatchEffects(next),
    };
  } catch (error) {
    if (!(error instanceof MutationError)) throw error;
    return refuseMatchSimulation(error.message, error.code);
  }
}

function simulationMatchCommands(
  rules: TurnGames
): typeof matchRoomModule.commands {
  return {
    ...matchRoomModule.commands,
    handleCommand(state, command, identity) {
      if (CheckpointSimulation.is(command.payload))
        return checkpointMatchSimulation(
          state,
          identity,
          command.payload.payload,
          rules
        );
      if (ExpireSimulation.is(command.payload))
        return expireMatchSimulation(
          state,
          identity,
          command.payload.payload,
          command.ts
        );
      if (DecideMultiplayerGame.is(command.payload))
        return identity === ROOM_SERVICE_IDENTITY
          ? decideLiveMatch(state, command.payload, rules, command.ts)
          : refuseMatchSimulation(
              'only accepted mutations decide a multiplayer game'
            );
      const current = matchRoomGame(state);
      if (
        current?.execution !== undefined &&
        MultiplayerGameChanged.is(command.payload)
      ) {
        const incoming = command.payload.payload;
        return matchRoomModule.commands.handleCommand(
          state,
          {
            ...command,
            payload: MultiplayerGameChanged({
              ...incoming,
              fen: current.fen,
              pgn: current.pgn,
              revision: current.revision,
              turn: current.turn,
              outcome: current.outcome,
              reason: current.reason,
              draw_offer_by: current.draw_offer_by,
              execution: current.execution,
            }),
          },
          identity
        );
      }
      return matchRoomModule.commands.handleCommand(state, command, identity);
    },
  };
}

export function simulationMatchRoom(
  rules: TurnGames
): RoomModule<RoomState, Message, Message, string> {
  if (!rules.games.some((game) => game.simulation !== undefined))
    return matchRoomModule;
  return {
    ...matchRoomModule,
    effects: {
      ...matchRoomModule.effects,
      recover: (state) => simulationMatchEffects(matchRoomGame(state)),
    },
    commands: simulationMatchCommands(rules),
    live: { start: (ports) => createControlledMatchSession(ports, rules) },
  };
}

function createLiveMatchSession(
  ports: LiveRoomPorts<Message>,
  rules: TurnGames
): SessionSimulation {
  return new SessionSimulation(
    {
      clock: ports.clock,
      get timers() {
        return ports.timers;
      },
      broadcast: ports.broadcast,
      commitCommand: ports.commitCommand,
      enqueue: ports.enqueue,
      onError: (error) => {
        simulationFailed('matched');
        ports.onError(error);
      },
    },
    {
      persist: ports.saveLiveState,
      select: (state) => selectMatchSimulation(state, rules),
      checkpoint: (view, position, change) =>
        CheckpointSimulation({ gameId: view.id, position, ...change }),
      project: (state, position, execution) => {
        const game = matchRoomGame(state);
        return game === null
          ? state
          : {
              ...state,
              [MATCH_GAME_KEY]: { ...game, fen: position, execution },
            };
      },
      measure: simulationMeasures('matched'),
      inputProcessed: simulationInputProcessingMeasures('matched'),
    }
  );
}

function createControlledMatchSession(
  ports: LiveRoomPorts<Message>,
  rules: TurnGames
): LiveRoomRuntime<RoomState, Message, string> {
  const session = createLiveMatchSession(ports, rules);
  let controllers: ReadonlyMap<string, string> = new Map<GameSide, string>();
  const control = new MatchSimulationControl(ports, () =>
    session.resetInputs()
  );
  return {
    recoverCommand: (state, payload) => session.recoverCommand(state, payload),
    projectState: (state) => session.projectState(state),
    stateChanged: (state) => {
      const view = selectMatchSimulation(state, rules);
      controllers = view?.controllers ?? new Map<GameSide, string>();
      if (view?.active !== true) control.clear();
      session.stateChanged(state);
    },
    presenceChanged: (actors) => session.presenceChanged(actors),
    dispose() {
      control.dispose();
      session.dispose();
    },
    async receiveSignal(command, identity, actor) {
      if (RequestSimulationSnapshot.is(command.payload))
        return session.receiveSignal(command, identity);
      const payload = command.payload;
      if (
        !SubmitMatchSimulationInput.is(payload) ||
        payload.payload.clientId !== actor.clientId ||
        controllers.get(payload.payload.input.payload.playerId) !== identity ||
        !(await control.accept(identity, payload.payload))
      )
        return {
          type: ROOM_ERROR_TYPE.conflict,
          reason: 'this device no longer controls the source space',
        };
      return session.receiveSignal(
        { ...command, payload: payload.payload.input },
        identity
      );
    },
  };
}
