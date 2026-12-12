import { describe, expect, test } from 'bun:test';
import type { Message } from '@pkgs/message-shared-ts/message';
import { CountingStorage } from '@pkgs/room-formal-harness-ts/counting-storage';
import { fieldOf } from '@pkgs/room-formal-harness-ts/json-guard';
import { AddOne, gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { SealNote } from '@pkgs/room-root-harness-ts/game-room-notes';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { MAX_WELCOME_ENTRIES_PER_FRAME } from '@pkgs/room-root-shared-ts/bounds';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';

const READERS = 12;

function kindOf(frame: unknown): unknown {
  return fieldOf(frame, 'kind');
}

function committedFrameOf(frames: unknown[]): unknown {
  return frames.find((frame) => kindOf(frame) === ROOM_WIRE_KIND.committed);
}

async function room(audienceCalls?: { count: number }) {
  const storage = new CountingStorage();
  const module = {
    ...gameRoomModule,
    commands: {
      ...gameRoomModule.commands,
      audience: (event: Message) => {
        if (audienceCalls !== undefined) audienceCalls.count += 1;
        return gameRoomModule.commands.audience?.(event) ?? null;
      },
    },
  };
  const server = new RoomServer<RoomState, Message, Message, string>({
    topic: 'room:budget',
    module,
    storage,
    clock: { now: () => 1_000 },
  });
  await server.hydrateFromStorage();
  const received = new Map<string, unknown[]>();
  for (let index = 0; index < READERS; index += 1) {
    const person = `p${String(index)}`;
    received.set(person, []);
    server.registerConnection(
      person,
      (frame) => received.get(person)?.push(frame),
      { id: person, clientId: person }
    );
  }
  return { server, storage, received };
}

function command(id: string, payload: unknown) {
  return { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.command, id, ts: 1, payload };
}

describe('hot-path budgets: operation counts that must not grow', () => {
  test('an accepted command costs one verdict read and one commit, and no log read', async () => {
    const { server, storage } = await room();
    storage.reset();
    const commands = 50;
    for (let index = 0; index < commands; index += 1)
      await server.handleClientMessage(
        'p0',
        'p0',
        command(`c${String(index)}`, AddOne({}))
      );
    expect(storage.callsTo('getDedupOutcome')).toBe(commands);
    expect(storage.callsTo('commitCommand')).toBe(commands);
    expect(storage.callsTo('putDedupOutcome')).toBe(0);
    expect(storage.callsTo('getLastSeq')).toBe(0);
    expect(storage.callsTo('loadEventsAfter')).toBe(0);
  });

  test('a refused command costs one verdict read and one verdict write, never a commit', async () => {
    const { server, storage } = await room();
    storage.reset();
    await server.handleClientMessage(
      'p0',
      'p0',
      command('bad', { not: 'a message' })
    );
    expect(storage.callsTo('getDedupOutcome')).toBe(1);
    expect(storage.callsTo('putDedupOutcome')).toBe(1);
    expect(storage.callsTo('commitCommand')).toBe(0);
  });

  test('a commit is serialized once and one frame object reaches every reader', async () => {
    const { server, received } = await room();
    await server.handleClientMessage('p0', 'p0', command('shared', AddOne({})));
    const committed = [...received.values()].map(committedFrameOf);
    expect(new Set(committed).size).toBe(1);
    expect(committed[0]).toBeDefined();
  });
});

describe('hot-path budgets: reads and fan-out that must not grow', () => {
  test('a sync request reads at most one page however long the log is', async () => {
    const { server, storage } = await room();
    for (let index = 0; index < MAX_WELCOME_ENTRIES_PER_FRAME + 5; index += 1)
      await server.handleClientMessage(
        'p0',
        'p0',
        command(`c${String(index)}`, AddOne({}))
      );
    storage.reset();
    for (let repeat = 0; repeat < 10; repeat += 1)
      await server.handleClientMessage('p1', 'p1', {
        v: WIRE_VERSION,
        kind: ROOM_WIRE_KIND.sync,
        fromSeq: 0,
      });
    expect(storage.loadLimits).toEqual(
      Array.from({ length: 10 }, () => MAX_WELCOME_ENTRIES_PER_FRAME)
    );
    expect(storage.callsTo('getLastSeq')).toBe(0);
  });

  test('the audience is computed once per event across all readers', async () => {
    const calls = { count: 0 };
    const { server } = await room(calls);
    await server.handleClientMessage('p0', 'p0', command('warm', AddOne({})));
    calls.count = 0;
    await server.handleClientMessage(
      'p0',
      'p0',
      command('secret', SealNote({ to: 'p3', text: 'for p3 only' }))
    );
    expect(calls.count).toBe(1);
  });
});
