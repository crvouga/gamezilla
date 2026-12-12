import { expect, test } from 'bun:test';
import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import {
  gameRoomModule,
  TallyChanged,
} from '@pkgs/room-root-harness-ts/game-room';
import {
  NoteSealed,
  readNotes,
  SealNote,
} from '@pkgs/room-root-harness-ts/game-room-notes';
import { RoomEventWithheld } from '@pkgs/room-root-shared-ts/private-events';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { committed, openClient, welcome } from './client-rig';
import { isEntriesFrame, shapedFrames } from './frame-shapes';
import {
  addOneCommand,
  connectPerson,
  framesOfKind,
  type ServerRig,
  startServer,
} from './server-rig';

const NOTE = 'meet at the north gate';

function sealCommand(id: string, to: string): Record<string, unknown> {
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id,
    ts: 1,
    payload: SealNote({ to, text: NOTE }),
  };
}

function eventsSent(frames: readonly unknown[]): readonly unknown[] {
  return frames.flatMap((frame) => entryEvents(frame));
}

function entryEvents(frame: unknown): readonly unknown[] {
  if (!isPlainRecord(frame)) return [];
  const entries = frame['entries'];
  if (!Array.isArray(entries)) return [];
  return entries.map((entry: unknown) =>
    isPlainRecord(entry) ? entry['event'] : undefined
  );
}

function heard(frames: readonly unknown[]): boolean {
  return JSON.stringify(frames).includes(NOTE);
}

async function sealedForBob(rig: ServerRig): Promise<void> {
  await rig.server.handleClientMessage(
    'alice',
    'alice',
    sealCommand('n1', 'bob')
  );
}

test('a sealed note reaches only its reader; everyone else receives the entry withheld', async () => {
  const rig = await startServer();
  const alice = connectPerson(rig, 'alice');
  const bob = connectPerson(rig, 'bob');
  const carol = connectPerson(rig, 'carol');
  await sealedForBob(rig);
  expect(eventsSent(bob.frames)).toEqual([
    NoteSealed({ to: 'bob', text: NOTE }),
  ]);
  for (const other of [alice, carol]) {
    expect(eventsSent(other.frames)).toEqual([RoomEventWithheld({})]);
    expect(heard(other.frames)).toBe(false);
  }
  const seqs = [alice, bob, carol].map(
    (c) =>
      shapedFrames(
        framesOfKind(c.frames, ROOM_WIRE_KIND.committed),
        isEntriesFrame
      )[0]?.entries[0]?.seq
  );
  expect(seqs).toEqual([1, 1, 1]);
  expect(readNotes(rig.server.getCommittedState(), 'bob')).toEqual([NOTE]);
});

test('someone joining after a sealed note is welcomed with it withheld', async () => {
  const rig = await startServer();
  connectPerson(rig, 'alice');
  await sealedForBob(rig);
  const dave = connectPerson(rig, 'dave');
  await rig.server.handleClientMessage('dave', 'dave', {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.sync,
    fromSeq: 0,
  });
  expect(eventsSent(dave.frames)).toEqual([RoomEventWithheld({})]);
  expect(heard(dave.frames)).toBe(false);
});

test('a retried command replays with the note still withheld from its sender', async () => {
  const rig = await startServer();
  const alice = connectPerson(rig, 'alice');
  connectPerson(rig, 'bob');
  await sealedForBob(rig);
  await sealedForBob(rig);
  expect(framesOfKind(alice.frames, ROOM_WIRE_KIND.committed)).toHaveLength(2);
  expect(heard(alice.frames)).toBe(false);
});

test('a public commit still reaches every reader as one shared frame', async () => {
  const rig = await startServer();
  const alice = connectPerson(rig, 'alice');
  const bob = connectPerson(rig, 'bob');
  await rig.server.handleClientMessage('alice', 'alice', addOneCommand('a1'));
  const [mine] = framesOfKind(alice.frames, ROOM_WIRE_KIND.committed);
  const [theirs] = framesOfKind(bob.frames, ROOM_WIRE_KIND.committed);
  expect(mine).toBe(theirs);
});

test('the leak check catches a room that forgets who may read a note', async () => {
  const { audience: _forgotten, ...commands } = gameRoomModule.commands;
  const rig = await startServer({ module: { ...gameRoomModule, commands } });
  const alice = connectPerson(rig, 'alice');
  connectPerson(rig, 'bob');
  await sealedForBob(rig);
  expect(heard(alice.frames)).toBe(true);
});

test("a device keeps its place in the log but nothing of someone else's note", async () => {
  const rig = await openClient();
  rig.transport.deliver(welcome([]));
  rig.transport.deliver(
    committed([
      {
        seq: 1,
        event: RoomEventWithheld({}),
        actor: { id: 'bob', clientId: 'bob' },
        ts: 1,
      },
    ])
  );
  expect(rig.room.getLastSeq()).toBe(1);
  expect(readNotes(rig.room.getSnapshot(), 'bob')).toEqual([]);
  expect(rig.errors).toEqual([]);
});

test('one commit keeps different private audiences isolated around a public event', async () => {
  const first = NoteSealed({ to: 'alice', text: 'first' });
  const second = NoteSealed({ to: 'bob', text: 'second' });
  const shared = TallyChanged({ by: 1 });
  const withheld = RoomEventWithheld({});
  const rig = await startServer({
    module: {
      ...gameRoomModule,
      commands: {
        ...gameRoomModule.commands,
        handleCommand: () => ({ ok: true, events: [first, shared, second] }),
      },
    },
  });
  try {
    const alice = connectPerson(rig, 'alice');
    const bob = connectPerson(rig, 'bob');
    const carol = connectPerson(rig, 'carol');
    await rig.server.handleClientMessage(
      'alice',
      'alice',
      addOneCommand('batch')
    );
    expect(eventsSent(alice.frames)).toEqual([first, shared, withheld]);
    expect(eventsSent(bob.frames)).toEqual([withheld, shared, second]);
    expect(eventsSent(carol.frames)).toEqual([withheld, shared, withheld]);
  } finally {
    rig.server.dispose();
  }
});
