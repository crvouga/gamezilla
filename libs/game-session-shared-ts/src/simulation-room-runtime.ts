import {
  RequestSimulationSnapshot,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  SpaceDeviceControlAttr,
  type SpaceDeviceControls,
} from '@libs/spaces-shared-ts/space-device-control';
import type { Message } from '@pkgs/message-shared-ts/message';
import type {
  LiveRoomPorts,
  LiveRoomRuntime,
} from '@pkgs/room-root-shared-ts/runtime';
import {
  ROOM_ERROR_TYPE,
  type RoomActor,
  type RoomCommand,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { GameSide, TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { LocalSimulationRelay } from './simulation-local-relay';
import {
  projectRoomSimulation,
  selectRoomSimulation,
} from './simulation-room-selection';
import { SessionSimulation } from './simulation-session-runtime';
import { CheckpointSimulation } from './simulation-session-state';
import {
  ClaimSimulationControl,
  SimulationSteering,
  SimulationSteeringChanged,
} from './simulation-steering';
import {
  simulationFailed,
  simulationInputProcessingMeasures,
  simulationMeasures,
} from './simulation-telemetry';

function sharedRoomSession(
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
        simulationFailed('room');
        ports.onError(error);
      },
    },
    {
      persist: ports.saveLiveState,
      project: projectRoomSimulation,
      select: (state) => selectRoomSimulation(state, rules, null),
      checkpoint: (view, position, change) =>
        CheckpointSimulation({ gameId: view.id, position, ...change }),
      measure: simulationMeasures('room'),
      inputProcessed: simulationInputProcessingMeasures('room'),
    }
  );
}

export function createRoomSimulationRuntime(
  ports: LiveRoomPorts<Message>,
  rules: TurnGames
): LiveRoomRuntime<RoomState, Message, string> {
  return new RoomSimulationRuntime(ports, rules);
}

class RoomSimulationRuntime
  implements LiveRoomRuntime<RoomState, Message, string>
{
  private readonly relay: LocalSimulationRelay;
  private readonly shared: SessionSimulation;
  private readonly steering = new SimulationSteering();
  private controllers: ReadonlyMap<GameSide, string> = new Map<
    GameSide,
    string
  >();
  private actors: readonly RoomActor[] = [];
  private devices: SpaceDeviceControls = {};

  constructor(
    private readonly ports: LiveRoomPorts<Message>,
    private readonly rules: TurnGames
  ) {
    this.relay = new LocalSimulationRelay(ports, rules);
    this.shared = sharedRoomSession(ports, rules);
  }

  private activeActors() {
    return this.actors.filter(
      (actor) =>
        this.devices[actor.id] === undefined ||
        this.devices[actor.id]?.clientId === actor.clientId
    );
  }

  private people() {
    return [...new Set(this.controllers.values())];
  }

  private publishSteering() {
    this.ports.broadcast(
      SimulationSteeringChanged({
        version: 1,
        steering: this.steering.bySide(this.controllers),
      })
    );
  }

  private steer() {
    if (this.steering.presence(this.actors, this.people(), this.devices))
      this.publishSteering();
  }

  recoverCommand(state: RoomState, payload: Message) {
    return this.shared.recoverCommand(state, payload);
  }
  projectState(state: RoomState) {
    return this.shared.projectState(state);
  }

  receiveSignal(command: RoomCommand, identity: string, actor: RoomActor) {
    if (this.relay.active) return this.relay.receive(command, identity, actor);
    if (ClaimSimulationControl.is(command.payload)) {
      if (this.devices[identity] !== undefined) return null;
      if (this.steering.claim(actor, this.people())) this.publishSteering();
      return null;
    }
    if (
      SubmitSimulationInput.is(command.payload) &&
      !this.steering.steers(actor)
    )
      return {
        type: ROOM_ERROR_TYPE.conflict,
        reason: 'another of your devices steers this game',
      };
    if (RequestSimulationSnapshot.is(command.payload)) this.publishSteering();
    return this.shared.receiveSignal(command, identity);
  }

  stateChanged(state: RoomState) {
    const next = SpaceDeviceControlAttr.controls.from(state);
    const transferred = this.people().some(
      (id) =>
        this.devices[id] !== undefined &&
        this.devices[id]?.token !== next[id]?.token
    );
    if (transferred) this.shared.resetInputs();
    this.devices = next;
    this.shared.presenceChanged(this.activeActors());
    this.shared.stateChanged(state);
    this.relay.update(state);
    const view = selectRoomSimulation(state, this.rules, null);
    this.controllers =
      view?.active === true ? view.controllers : new Map<GameSide, string>();
    this.steer();
  }

  presenceChanged(next: readonly RoomActor[]) {
    this.actors = next;
    this.shared.presenceChanged(this.activeActors());
    this.relay.presence(next);
    this.steer();
  }

  dispose() {
    this.shared.dispose();
    this.relay.dispose();
  }
}
