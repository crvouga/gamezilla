import type { connectRoomSimulation } from '@libs/game-session-client-ts/room-simulation-session';
import {
  type GameSession,
  GameSessionsAttr,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { SpaceDeviceControlAttr } from '@libs/spaces-shared-ts/space-device-control';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { raceGame } from './reference-race-game';
import { SimulationDevice } from './reference-simulation-device';

type Options = Parameters<typeof connectRoomSimulation>[0];
type Message = Parameters<Options['room']['sendSignal']>[0];

export class DeviceSimulation {
  readonly time = createHarnessClock();
  readonly clock = this.time.clock;
  readonly timers = this.time.timers;
  readonly game: GameSession = {
    ...newGameSession({
      id: 'race',
      creator: 'alice',
      position: raceGame.registration.rules.initial(),
    }),
    black: { kind: 'local', person: '' },
    ready: ['white', 'black'],
    status: 'active',
  };
  state: RoomState = {
    ...GameSessionsAttr({ current: this.game, history: [] }),
    ...RoomMetaAttr.isSynced(true),
    ...SpaceDeviceControlAttr.controls({
      alice: { clientId: 'first', token: 'first-1' },
    }),
  };
  readonly changed = new Set<() => void>();
  readonly receivers = new Set<(message: Message) => void>();
  readonly errors: unknown[] = [];
  private sequence = 0;
  nextId = () => `message-${++this.sequence}`;
  notify() {
    for (const listener of [...this.changed]) listener();
  }
  emit(message: Message) {
    for (const receive of [...this.receivers]) receive(message);
  }
  device(clientId: string) {
    return new SimulationDevice(this, clientId);
  }
  current() {
    return GameSessionsAttr.from(this.state).current;
  }
  transfer(clientId: string, token: string) {
    this.state = {
      ...this.state,
      ...SpaceDeviceControlAttr.controls({ alice: { clientId, token } }),
    };
    this.notify();
  }
  sync(synced: boolean) {
    this.state = { ...this.state, ...RoomMetaAttr.isSynced(synced) };
    this.notify();
  }
  async settle() {
    for (let turn = 0; turn < 100; turn++) await Promise.resolve();
  }
}

export function deviceSimulation() {
  return new DeviceSimulation();
}
