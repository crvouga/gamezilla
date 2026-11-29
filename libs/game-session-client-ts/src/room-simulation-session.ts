import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import { soloGameSession } from '@libs/game-session-shared-ts/game-session-local';
import {
  type GameSession,
  GameSessionsAttr,
} from '@libs/game-session-shared-ts/game-session-state';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import {
  ClaimSimulationControl,
  SimulationSteeringChanged,
} from '@libs/game-session-shared-ts/simulation-steering';
import {
  simulationFrameMeasures,
  simulationReplicaMeasures,
} from '@libs/game-session-shared-ts/simulation-telemetry';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { forwardLocalSimulation } from './local-simulation-forwarding';
import {
  connectSimulationPresentation,
  type FrameScheduler,
} from './simulation-presentation-session';

export function connectRoomSimulation(options: {
  readonly room: SpaceOpenRoomEntry['room'];
  readonly game: GameSession;
  readonly owner: string;
  readonly rules: TurnGames;
  readonly clock: Clock;
  readonly timers: Timers;
  /** The display's frames; absent, the document's own window. */
  readonly frames?: FrameScheduler;
  readonly createId: CreateId;
  readonly changed: (value: {
    position: string | null;
    paused: boolean;
    stale: boolean;
  }) => void;
  readonly failed: (error: unknown) => void;
  /** Which device steers each seat a person controls, as the room says. */
  readonly steered?: (steering: Readonly<Record<string, string>>) => void;
}) {
  const { room, game, rules, clock, timers, createId } = options;
  const definition = rules.simulation(rules.forPosition(game.fen).id)!;
  const local =
    soloGameSession(game, rules) && game.creator === options.owner
      ? new LocalSimulationSession({
          room,
          refusal: (snapshot) =>
            String(RoomMetaAttr.lastError.from(snapshot)?.['reason'] ?? ''),
          owner: game.creator,
          rules,
          clock,
          timers,
          createId,
          onError: options.failed,
        })
      : null;
  const stopForwarding =
    local === null ? () => {} : forwardLocalSimulation(local, room);
  const mode = local === null ? 'room' : 'local';
  const connection = connectSimulationPresentation({
    simulation: definition,
    clock,
    ...(options.frames === undefined ? {} : { frames: options.frames }),
    framed: simulationFrameMeasures(mode),
    generation: () => {
      const execution = GameSessionsAttr.from(room.getSnapshot()).current
        ?.execution;
      return execution === undefined
        ? undefined
        : `${execution.epoch}:${execution.inputGeneration}`;
    },
    isReady: () =>
      local === null
        ? RoomMetaAttr.isSynced.from(room.getSnapshot())
        : local.isReady(),
    send: local === null ? room.sendSignal.bind(room) : local.send.bind(local),
    subscribeSignal:
      local === null
        ? (receive) =>
            // The room says which device steers on the same signal subscription.
            room.subscribeSignal((message) => {
              if (SimulationSteeringChanged.is(message))
                options.steered?.(message.payload.steering);
              else receive(message);
            })
        : local.subscribe.bind(local),
    subscribeRoom: room.subscribe.bind(room),
    changed: options.changed,
    measure: simulationReplicaMeasures(mode),
  });
  if (local === null) connection.refresh();
  else local.flush().then(connection.refresh, options.failed);
  return {
    replica: connection.replica,
    chooseLocal: (choice: GameSessionChoice) => local?.choose(choice) ?? null,
    /** A local game this device saw begin elsewhere runs on that device. */
    runsElsewhere: () => local?.runsElsewhere() ?? false,
    /** Steer this person's seats of a shared game from this device. */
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
