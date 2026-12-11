import { simulationDevicePayload } from '@libs/game-session-harness-ts/simulation-device-room';
import {
  type SimulationInputPayload,
  type SimulationSnapshotPayload,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  ROOM_SERVER_ENDPOINT,
  type RoomServerIngress,
} from '@pkgs/room-root-harness-ts/network';
import {
  type ClientToServerWire,
  parseClientToServerWire,
  parseServerToClientWire,
  type ServerToClientWire,
} from '@pkgs/room-root-shared-ts/wire';

export type WireTally = {
  frames: number;
  bytes: number;
  maxFrameBytes: number;
};
const empty = (): WireTally => ({ frames: 0, bytes: 0, maxFrameBytes: 0 });

export type Emission = SimulationSnapshotPayload & {
  readonly atMs: number;
  readonly bytes: number;
  recipients: number;
};

export type SentInput = {
  readonly client: string;
  readonly connectionId: string;
  readonly input: SimulationInputPayload;
  readonly atMs: number;
};

export type Rejection = {
  readonly client: string;
  readonly commandId: string;
  readonly reason: string;
};

export type ConnectionTraffic = { up: WireTally; down: WireTally };

const CLIENT_PREFIX = 'room:client:';

function add(tally: WireTally, bytes: number): void {
  tally.frames += 1;
  tally.bytes += bytes;
  tally.maxFrameBytes = Math.max(tally.maxFrameBytes, bytes);
}

function isIngress(value: unknown): value is RoomServerIngress {
  return (
    typeof value === 'object' &&
    value !== null &&
    'connectionId' in value &&
    typeof value.connectionId === 'string' &&
    'identity' in value &&
    typeof value.identity === 'string' &&
    'payload' in value
  );
}

function isServerWire(value: unknown): value is ServerToClientWire {
  return parseServerToClientWire(value) !== null;
}

function isClientWire(value: unknown): value is ClientToServerWire {
  return parseClientToServerWire(value) !== null;
}

export class LightCyclesWireTap {
  readonly emissions: Emission[] = [];
  readonly inputs: SentInput[] = [];
  readonly rejections: Rejection[] = [];
  readonly welcomes = new Map<string, number>();
  readonly connectionIds = new Map<string, Set<string>>();
  private readonly lastSent = new Map<string, Emission>();
  private readonly byWire = new WeakMap<object, Emission | number>();
  private traffic = new Map<string, ConnectionTraffic>();
  private snapshots = empty();
  private publications = empty();

  constructor(private readonly now: () => number) {}

  record(from: string, to: string, raw: unknown): void {
    const server = from === ROOM_SERVER_ENDPOINT;
    const client = (server ? to : from).slice(CLIENT_PREFIX.length);
    if (server) this.recordDownFrame(client, raw);
    else this.recordUpFrame(client, raw);
  }

  private recordDownFrame(client: string, wire: unknown): void {
    const bytes = this.bytesOf(wire);
    add(this.trafficOf(client).down, bytes);
    if (isServerWire(wire)) this.recordDown(client, wire, bytes);
  }

  private recordUpFrame(client: string, raw: unknown): void {
    if (!isIngress(raw))
      throw new Error('a client frame must arrive as a room ingress');
    const bytes = this.bytesOf(raw.payload);
    add(this.trafficOf(client).up, bytes);
    this.recordUp(client, raw);
  }

  private recordDown(
    client: string,
    wire: ServerToClientWire,
    bytes: number
  ): void {
    if (wire.kind === 'welcome')
      this.welcomes.set(client, (this.welcomes.get(client) ?? 0) + 1);
    if (wire.kind === 'rejected') {
      this.rejections.push({
        client,
        commandId: wire.commandId,
        reason:
          'reason' in wire.error ? String(wire.error.reason) : wire.error.type,
      });
      return;
    }
    if (wire.kind !== 'signal' || !SimulationStateChanged.is(wire.payload))
      return;
    add(this.snapshots, bytes);
    const known = this.byWire.get(wire);
    let emission = typeof known === 'object' ? known : undefined;
    if (emission === undefined) {
      emission = {
        ...wire.payload.payload,
        atMs: this.now(),
        bytes,
        recipients: 0,
      };
      this.byWire.set(wire, emission);
      this.emissions.push(emission);
      add(this.publications, bytes);
    }
    emission.recipients += 1;
    this.lastSent.set(client, emission);
  }

  private recordUp(client: string, ingress: RoomServerIngress): void {
    const ids = this.connectionIds.get(client) ?? new Set<string>();
    ids.add(ingress.connectionId);
    this.connectionIds.set(client, ids);
    const wire = ingress.payload;
    if (!isClientWire(wire) || wire.kind !== 'signal') return;
    const message = simulationDevicePayload(wire.payload);
    if (!SubmitSimulationInput.is(message)) return;
    this.inputs.push({
      client,
      connectionId: ingress.connectionId,
      input: message.payload,
      atMs: this.now(),
    });
  }

  private bytesOf(wire: unknown): number {
    if (typeof wire !== 'object' || wire === null)
      throw new Error('a room frame must be an object');
    const known = this.byWire.get(wire);
    if (typeof known === 'number') return known;
    if (known !== undefined) return known.bytes;
    const bytes = new TextEncoder().encode(JSON.stringify(wire)).byteLength;
    this.byWire.set(wire, bytes);
    return bytes;
  }

  private trafficOf(client: string): ConnectionTraffic {
    const known = this.traffic.get(client);
    if (known !== undefined) return known;
    const created = { up: empty(), down: empty() };
    this.traffic.set(client, created);
    return created;
  }

  lastSentTo(client: string): Emission | null {
    return this.lastSent.get(client) ?? null;
  }

  latest(): Emission | null {
    return this.emissions.at(-1) ?? null;
  }

  read() {
    return {
      connections: Object.fromEntries(
        [...this.traffic]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([id, traffic]) => [
            id,
            { up: { ...traffic.up }, down: { ...traffic.down } },
          ])
      ),
      snapshots: { ...this.snapshots },
      publications: { ...this.publications },
    };
  }

  resetTraffic(): void {
    this.traffic = new Map();
    this.snapshots = empty();
    this.publications = empty();
  }
}
