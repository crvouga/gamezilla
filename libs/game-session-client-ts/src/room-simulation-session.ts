import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import { gameSessionCreatorCan } from '@libs/game-session-shared-ts/game-session-creator-permission';
import { soloGameSession } from '@libs/game-session-shared-ts/game-session-local';
import {
  type GameSession,
  GameSessionsAttr,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  type LocalSimulationRoom,
  LocalSimulationSession,
} from '@libs/game-session-shared-ts/simulation-local-session';
import { simulationBotsOf } from '@libs/game-session-shared-ts/simulation-room-selection';
import { SimulationSteeringChanged } from '@libs/game-session-shared-ts/simulation-steering';
import {
  simulationFrameMeasures,
  simulationReplicaMeasures,
} from '@libs/game-session-shared-ts/simulation-telemetry';
import {
  RequestSimulationSnapshot,
  type SimulationSnapshotPayload,
  SimulationStateChanged,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  type SimulationOrigin,
  UNKNOWN_SIMULATION_ORIGIN,
} from '@libs/game-simulation-shared-ts/simulation-replica-origin';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import { SpaceDeviceControlAttr } from '@libs/spaces-shared-ts/space-device-control';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { forwardLocalSimulation } from './local-simulation-forwarding';
import {
  connectSimulationPresentation,
  type FrameScheduler,
  type PresentationVisibility,
} from './simulation-presentation-session';

type RoomSimulationOptions = {
  readonly room: LocalSimulationRoom &
    Pick<SpaceOpenRoomEntry['room'], 'status'> & {
      readonly live: Pick<SpaceOpenRoomEntry['room']['live'], 'watch' | 'send'>;
    };
  readonly game: GameSession;
  readonly owner: string;
  readonly clientId: string;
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
  readonly latestSnapshot?: () => SimulationSnapshotPayload | undefined;
  readonly accepted?: Parameters<
    typeof connectSimulationPresentation
  >[0]['accepted'];
  readonly steered?: (steering: Readonly<Record<string, string>>) => void;
};

type RoomSignalReceiver = Parameters<
  SpaceOpenRoomEntry['room']['live']['watch']
>[0];

function startLocalSimulation(
  options: RoomSimulationOptions,
  rules: TurnGames,
  ownsControl: () => boolean
): LocalSimulationSession | null {
  const { room, game, clock, timers, createId } = options;
  if (
    !ownsControl() ||
    !soloGameSession(game, rules) ||
    !gameSessionCreatorCan(game, options.owner, PERMISSION.gameSessionRunLocal)
  )
    return null;
  return new LocalSimulationSession({
    room,
    owner: game.creator,
    rules,
    clock,
    timers,
    createId,
    onError: (error) => {
      if (ownsControl()) options.failed(error);
    },
    ownsControl,
    controlToken: present(
      SpaceDeviceControlAttr.controls.from(room.state.read())[options.owner]
        ?.token,
      'local controller token'
    ),
    ...(options.latestSnapshot === undefined
      ? {}
      : { latestSnapshot: options.latestSnapshot }),
  });
}

function roomExecutionGeneration(
  room: RoomSimulationOptions['room']
): string | undefined {
  const execution = GameSessionsAttr.from(room.state.read()).current?.execution;
  return execution === undefined
    ? undefined
    : `${execution.epoch}:${execution.inputGeneration}`;
}

function roomSimulationOrigin(
  room: RoomSimulationOptions['room']
): SimulationOrigin {
  const current = GameSessionsAttr.from(room.state.read()).current;
  return current === null
    ? UNKNOWN_SIMULATION_ORIGIN
    : { seed: current.id, bots: simulationBotsOf(current) };
}

function subscribeSimulationSignals(
  room: RoomSimulationOptions['room'],
  local: LocalSimulationSession | null,
  steered: RoomSimulationOptions['steered']
): (receive: RoomSignalReceiver) => () => void {
  if (local !== null) return local.subscribe.bind(local);
  return (receive) =>
    room.live.watch((message) => {
      if (SimulationSteeringChanged.is(message))
        steered?.(message.payload.steering);
      else receive(message);
    });
}

function connectSimulationDevice(
  options: RoomSimulationOptions,
  ownsControl: () => boolean,
  subscribeGeneration: (listener: () => void) => () => void
) {
  const { room, game, rules, clock } = options;
  const definition = present(
    rules.simulation(rules.forPosition(game.fen).id),
    'rules.simulation(rules.forPosition(game.fen).id)'
  );
  const local = startLocalSimulation(options, rules, ownsControl);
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
      local === null ? room.status.read().isSynced : local.isReady(),
    send: (message) => {
      if (!RequestSimulationSnapshot.is(message) && !ownsControl()) return null;
      return local === null ? room.live.send(message) : local.send(message);
    },
    subscribeSignal: subscribeSimulationSignals(room, local, options.steered),
    subscribeRoom: (listener) => {
      if (local !== null) return room.state.watch(listener);
      const stopGeneration = subscribeGeneration(listener);
      const stopSync = room.status.watch((status) => status.isSynced, listener);
      return () => {
        stopGeneration();
        stopSync();
      };
    },
    changed: options.changed,
    accepted: options.accepted,
    measure: simulationReplicaMeasures(mode),
  });
  if (local === null) connection.refresh();
  else
    local.flush().then(connection.refresh, (error) => {
      if (ownsControl()) options.failed(error);
    });
  return {
    replica: connection.replica,
    chooseLocal: (choice: GameSessionChoice) => local?.choose(choice) ?? null,
    runsElsewhere: () => local?.runsElsewhere() ?? false,
    dispose: () => {
      stopForwarding();
      connection.dispose();
      local?.dispose();
    },
  };
}

function controlToken({ room, owner, clientId }: RoomSimulationOptions) {
  const control = SpaceDeviceControlAttr.controls.from(room.state.read())[
    owner
  ];
  return control?.clientId === clientId ? control.token : undefined;
}

export function connectRoomSimulation(options: RoomSimulationOptions) {
  const token = () => controlToken(options);
  let latest: SimulationSnapshotPayload | undefined;
  const remember = (snapshot: SimulationSnapshotPayload) => {
    if (snapshot.epoch !== roomExecutionGeneration(options.room)) return;
    if (latest?.epoch !== snapshot.epoch || snapshot.tick >= latest.tick)
      latest = snapshot;
  };
  const stopSnapshots = options.room.live.watch((message) => {
    if (SimulationStateChanged.is(message)) remember(message.payload);
  });
  let disposed = false;
  let generation = token();
  let onGeneration: (() => void) | undefined;
  let connection: ReturnType<typeof connectSimulationDevice>;
  const connect = () => {
    const lease = generation;
    return connectSimulationDevice(
      { ...options, latestSnapshot: () => latest },
      () => !disposed && lease !== undefined && token() === lease,
      (listener) => {
        onGeneration = listener;
        return () => {
          onGeneration = undefined;
        };
      }
    );
  };
  const unsubscribe = options.room.state.watch(() => {
    if (disposed) return;
    if (token() === generation) return onGeneration?.();
    generation = token();
    connection.dispose();
    options.steered?.({});
    connection = connect();
  });
  connection = connect();
  const ownsControl = () => !disposed && token() !== undefined;
  return {
    replica: {
      control: (...args: Parameters<typeof connection.replica.control>) =>
        ownsControl() && connection.replica.control(...args),
      release: () => connection.replica.release(),
      confirmedPosition: () => connection.replica.confirmedPosition(),
      sampledTick: () => connection.replica.sampledTick(),
    },
    chooseLocal: (choice: GameSessionChoice) =>
      ownsControl() ? connection.chooseLocal(choice) : null,
    runsElsewhere: () => !ownsControl() || connection.runsElsewhere(),
    dispose: () => {
      if (disposed) return;
      unsubscribe();
      stopSnapshots();
      connection.dispose();
      disposed = true;
    },
  };
}
