import type { Message } from '@pkgs/message-shared-ts/message';
import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import {
  AddOne,
  gameRoomModule,
  TakeOne,
  TallyChanged,
} from '@pkgs/room-root-harness-ts/game-room';
import type { LogEntry, RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { FakeTransport } from './fake-transport';
import { CountingClientStorage } from './memory-storage';
import { testPorts } from './ports';

export const ACTOR = { id: 'alice', clientId: 'tab' } as const;

export type Change = 1 | -1;

export type ClientRig = {
  readonly room: RoomClient<RoomState, Message, Message, string>;
  readonly transport: FakeTransport;
  readonly storage: CountingClientStorage;
  readonly errors: unknown[];
  readonly fireTimers: () => void;
  readonly handles: () => number;
  readonly changes: Change[];
};

export async function openClient(
  storage = new CountingClientStorage()
): Promise<ClientRig> {
  const ports = testPorts();
  const transport = new FakeTransport();
  const errors: unknown[] = [];
  let handles = 0;
  const module = {
    ...gameRoomModule,
    commands: {
      ...gameRoomModule.commands,
      handleCommand: (
        ...args: Parameters<typeof gameRoomModule.commands.handleCommand>
      ) => {
        handles += 1;
        return gameRoomModule.commands.handleCommand(...args);
      },
    },
  };
  const room = await RoomClient.open<RoomState, Message, Message, string>({
    topic: 't',
    module,
    storage,
    transport,
    identity: ACTOR.id,
    clock: ports.clock,
    timers: ports.timers,
    createId: ports.createId,
    onError: (error) => {
      errors.push(error);
    },
  });
  return {
    room,
    transport,
    storage,
    errors,
    fireTimers: ports.fire,
    handles: () => handles,
    changes: [],
  };
}

export function change(rig: ClientRig, by: Change): void {
  rig.changes.push(by);
  rig.room.dispatch(by === 1 ? AddOne({}) : TakeOne({}));
}

export function tallyEntry(seq: number, person: string, by: number): LogEntry {
  return {
    seq,
    event: TallyChanged({ by }),
    actor: { id: person, clientId: person },
    ts: 1,
  };
}

export function welcome(
  entries: readonly LogEntry[],
  lastSeq = entries.at(-1)?.seq ?? 0
) {
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.welcome,
    fromSeq: 0,
    lastSeq,
    entries,
  };
}

export function committed(entries: readonly LogEntry[], commandId?: string) {
  return commandId === undefined
    ? { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.committed, entries }
    : { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.committed, commandId, entries };
}

function isCommandFrame(frame: unknown): frame is { id: string } {
  return (
    isPlainRecord(frame) &&
    frame['kind'] === ROOM_WIRE_KIND.command &&
    typeof frame['id'] === 'string'
  );
}

export function sentCommands(rig: ClientRig): readonly { id: string }[] {
  return rig.transport.sent.filter(isCommandFrame);
}

export function commandId(rig: ClientRig, n: number): string {
  const sent = sentCommands(rig)[n - 1];
  if (sent === undefined) throw new Error(`alice has not sent command ${n}`);
  return sent.id;
}

export function nextSeq(rig: ClientRig): number {
  return rig.room.getLastSeq() + 1;
}
