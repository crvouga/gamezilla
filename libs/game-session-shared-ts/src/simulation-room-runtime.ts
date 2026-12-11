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
  RoomRuntime,
  RoomRuntimePorts,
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
  ports: RoomRuntimePorts<Message>,
  rules: TurnGames
): SessionSimulation {
  return new SessionSimulation(
    {
      clock: ports.clock,
      get timers() {
        return ports.timers;
      },
      publish: ports.publish,
      commit: ports.commit,
      enqueue: ports.enqueue,
      onError: (error) => {
        simulationFailed('room');
        ports.onError(error);
      },
    },
    {
      persist: ports.checkpoint,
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
  ports: RoomRuntimePorts<Message>,
  rules: TurnGames
): RoomRuntime<RoomState, Message, string> {
  return new RoomSimulationRuntime(ports, rules);
}

class RoomSimulationRuntime implements RoomRuntime<RoomState, Message, string> {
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
    private readonly ports: RoomRuntimePorts<Message>,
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
    this.ports.publish(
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

  recover(state: RoomState, payload: Message) {
    return this.shared.recover(state, payload);
  }
  project(state: RoomState) {
    return this.shared.project(state);
  }

  receive(command: RoomCommand, identity: string, actor: RoomActor) {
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
    return this.shared.receive(command, identity);
  }

  update(state: RoomState) {
    const next = SpaceDeviceControlAttr.controls.from(state);
    const transferred = this.people().some(
      (id) =>
        this.devices[id] !== undefined &&
        this.devices[id]?.token !== next[id]?.token
    );
    if (transferred) this.shared.resetInputs();
    this.devices = next;
    this.shared.presence(this.activeActors());
    this.shared.update(state);
    this.relay.update(state);
    const view = selectRoomSimulation(state, this.rules, null);
    this.controllers =
      view?.active === true ? view.controllers : new Map<GameSide, string>();
    this.steer();
  }

  presence(next: readonly RoomActor[]) {
    this.actors = next;
    this.shared.presence(this.activeActors());
    this.relay.presence(next);
    this.steer();
  }

  dispose() {
    this.shared.dispose();
    this.relay.dispose();
  }
}
