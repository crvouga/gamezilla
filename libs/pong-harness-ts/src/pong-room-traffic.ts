import { simulationDevicePayload } from '@libs/game-session-harness-ts/simulation-device-room';
import {
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { ROOM_SERVER_ENDPOINT } from '@pkgs/room-root-harness-ts/network';
import {
  type ClientToServerWire,
  type ServerToClientWire,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';

type Tally = { frames: number; bytes: number; maxFrameBytes: number };
const empty = (): Tally => ({ frames: 0, bytes: 0, maxFrameBytes: 0 });

type RoomWire = ClientToServerWire | ServerToClientWire;

function isRoomWire(raw: unknown): raw is RoomWire {
  return (
    typeof raw === 'object' &&
    raw !== null &&
    'v' in raw &&
    raw.v === WIRE_VERSION &&
    'kind' in raw &&
    typeof raw.kind === 'string'
  );
}

function wireOf(raw: unknown): RoomWire {
  if (isRoomWire(raw)) return raw;
  throw new Error('Pong room traffic frame is not a room wire message');
}

function uplinkPayloadOf(raw: unknown): unknown {
  if (typeof raw === 'object' && raw !== null && 'payload' in raw)
    return raw.payload;
  throw new Error('Pong room uplink frame has no payload');
}

export class PongRoomTraffic {
  private uplink = empty();
  private downlink = empty();
  private snapshots = empty();
  private snapshotPublications = empty();
  private inputs = empty();
  private encoded = new WeakMap<object, number>();

  record(from: string, raw: unknown): void {
    const server = from === ROOM_SERVER_ENDPOINT;
    const wire = wireOf(server ? raw : uplinkPayloadOf(raw));
    let bytes = this.encoded.get(wire);
    const firstDelivery = bytes === undefined;
    if (bytes === undefined) {
      bytes = new TextEncoder().encode(JSON.stringify(wire)).byteLength;
      this.encoded.set(wire, bytes);
    }
    this.add(server ? this.downlink : this.uplink, bytes);
    if (wire.kind !== 'signal') return;
    if (server && SimulationStateChanged.is(wire.payload)) {
      this.add(this.snapshots, bytes);
      if (firstDelivery) this.add(this.snapshotPublications, bytes);
    }
    const input = simulationDevicePayload(wire.payload);
    if (!server && SubmitSimulationInput.is(input))
      this.add(this.inputs, bytes);
  }

  reset(): void {
    this.uplink = empty();
    this.downlink = empty();
    this.snapshots = empty();
    this.snapshotPublications = empty();
    this.inputs = empty();
    this.encoded = new WeakMap();
  }

  read() {
    return {
      uplink: { ...this.uplink },
      downlink: { ...this.downlink },
      snapshots: { ...this.snapshots },
      snapshotPublications: { ...this.snapshotPublications },
      inputs: { ...this.inputs },
    };
  }

  private add(tally: Tally, bytes: number): void {
    tally.frames++;
    tally.bytes += bytes;
    tally.maxFrameBytes = Math.max(tally.maxFrameBytes, bytes);
  }
}
