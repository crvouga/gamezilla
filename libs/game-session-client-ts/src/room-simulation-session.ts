import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import { soloGameSession } from '@libs/game-session-shared-ts/game-session-local';
import {
  type GameSession,
  GameSessionsAttr,
} from '@libs/game-session-shared-ts/game-session-state';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import { simulationBotsOf } from '@libs/game-session-shared-ts/simulation-room-selection';
import {
  ClaimSimulationControl,
  SimulationSteeringChanged,
} from '@libs/game-session-shared-ts/simulation-steering';
import {
  simulationFrameMeasures,
  simulationReplicaMeasures,
} from '@libs/game-session-shared-ts/simulation-telemetry';
import {
  type SimulationOrigin,
  UNKNOWN_SIMULATION_ORIGIN,
} from '@libs/game-simulation-shared-ts/simulation-replica-origin';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { forwardLocalSimulation } from './local-simulation-forwarding';
import {
  connectSimulationPresentation,
  type FrameScheduler,
  type PresentationVisibility,
} from './simulation-presentation-session';

type RoomSimulationOptions = {
  readonly room: SpaceOpenRoomEntry['room'];
  readonly game: GameSession;
  readonly owner: string;
  readonly rules: TurnGames;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly frames?: FrameScheduler;
  readonly visibility?: PresentationVisibility;
  readonly createId: CreateId;
  readonly changed: (value: {
    position: string | null;
    paused: boolean;
    stale: boolean;
  }) => void;
  readonly failed: (error: unknown) => void;
  readonly steered?: (steering: Readonly<Record<string, string>>) => void;
};

type RoomSignalReceiver = Parameters<
  SpaceOpenRoomEntry['room']['subscribeSignal']
>[0];

function startLocalSimulation(
  options: RoomSimulationOptions,
  rules: TurnGames
): LocalSimulationSession | null {
  const { room, game, clock, timers, createId } = options;
  if (!soloGameSession(game, rules) || game.creator !== options.owner)
    return null;
  return new LocalSimulationSession({
    room,
    refusal: (snapshot) =>
      String(RoomMetaAttr.lastError.from(snapshot)?.['reason'] ?? ''),
    owner: game.creator,
    rules,
    clock,
    timers,
    createId,
    onError: options.failed,
  });
}

function roomExecutionGeneration(
  room: SpaceOpenRoomEntry['room']
): string | undefined {
  const execution = GameSessionsAttr.from(room.getSnapshot()).current
    ?.execution;
  return execution === undefined
    ? undefined
    : `${execution.epoch}:${execution.inputGeneration}`;
}

function roomSimulationOrigin(
  room: SpaceOpenRoomEntry['room']
): SimulationOrigin {
  const current = GameSessionsAttr.from(room.getSnapshot()).current;
  return current === null
    ? UNKNOWN_SIMULATION_ORIGIN
    : { seed: current.id, bots: simulationBotsOf(current) };
}

function subscribeSimulationSignals(
  room: SpaceOpenRoomEntry['room'],
  local: LocalSimulationSession | null,
  steered: RoomSimulationOptions['steered']
): (receive: RoomSignalReceiver) => () => void {
  if (local !== null) return local.subscribe.bind(local);
  return (receive) =>
    room.subscribeSignal((message) => {
      if (SimulationSteeringChanged.is(message))
        steered?.(message.payload.steering);
      else receive(message);
    });
}

export function connectRoomSimulation(options: RoomSimulationOptions) {
  const { room, game, rules, clock } = options;
  const definition = present(
    rules.simulation(rules.forPosition(game.fen).id),
    'rules.simulation(rules.forPosition(game.fen).id)'
  );
  const local = startLocalSimulation(options, rules);
  const stopForwarding =
    local === null ? () => {} : forwardLocalSimulation(local, room);
  const mode = local === null ? 'room' : 'local';
  const connection = connectSimulationPresentation({
    simulation: definition,
    clock,
    ...(options.frames === undefined ? {} : { frames: options.frames }),
    ...(options.visibility === undefined
      ? {}
      : { visibility: options.visibility }),
    framed: simulationFrameMeasures(mode),
    generation: () => roomExecutionGeneration(room),
    origin: () => roomSimulationOrigin(room),
    isReady: () =>
      local === null
        ? RoomMetaAttr.isSynced.from(room.getSnapshot())
        : local.isReady(),
    send: local === null ? room.sendSignal.bind(room) : local.send.bind(local),
    subscribeSignal: subscribeSimulationSignals(room, local, options.steered),
    subscribeRoom: room.subscribe.bind(room),
    changed: options.changed,
    measure: simulationReplicaMeasures(mode),
  });
  if (local === null) connection.refresh();
  else local.flush().then(connection.refresh, options.failed);
  return {
    replica: connection.replica,
    chooseLocal: (choice: GameSessionChoice) => local?.choose(choice) ?? null,
    runsElsewhere: () => local?.runsElsewhere() ?? false,
    claim:
      local === null
        ? () => {
            room.sendSignal(ClaimSimulationControl({ version: 1 }));
          }
        : undefined,
    dispose: () => {
      stopForwarding();
      connection.dispose();
      local?.dispose();
    },
  };
}
