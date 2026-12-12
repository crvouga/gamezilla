import { describe, expect, test } from 'bun:test';
import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import {
  AddOne,
  gameRoomModule,
  readTally,
} from '@pkgs/room-root-harness-ts/game-room';
import { MAX_WELCOME_ENTRIES_PER_FRAME } from '@pkgs/room-root-shared-ts/bounds';
import {
  ROOM_PRESENCE_IDENTITY,
  ROOM_SCHEDULER_IDENTITY,
} from '@pkgs/room-root-shared-ts/builtin';
import {
  fireDueSchedules,
  ScheduleRuntime,
} from '@pkgs/room-root-shared-ts/schedule-runtime';
import {
  ROOM_SERVICE_GRANT,
  ROOM_SERVICE_IDENTITY,
} from '@pkgs/room-root-shared-ts/service-identity';
import {
  isClientCommandId,
  MAX_WIRE_ID_LENGTH,
  parseClientToServerWire,
  ROOM_WIRE_KIND,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';
import {
  addOneCommand,
  connectPerson,
  framesOfKind,
  startServer,
} from './server-rig';

const dropMessage = (): undefined => undefined;

describe('a client cannot claim an id the room mints for itself', () => {
  test.each([
    'availability:1000:1',
    'presence:1000:1',
    'space-restrictions:abc',
    'room:scheduler',
    'has space',
    'a/b',
    '',
  ])('command id %p never reaches the room', async (id) => {
    // regression: room-client-claims-system-command-id
    const rig = await startServer();
    connectPerson(rig, 'alice');
    expect(parseClientToServerWire({ ...addOneCommand(id) })).toBeNull();
    await rig.server.peer('alice', 'alice').receive(addOneCommand(id));
    expect(readTally(rig.server.getCommittedState())).toBe(0);
    expect(rig.storage.dedup.size).toBe(0);
    expect(rig.storage.entries).toHaveLength(0);
  });

  test('an id longer than the wire bound is ignored without being stored', async () => {
    // regression: room-client-claims-system-command-id
    const rig = await startServer();
    const alice = connectPerson(rig, 'alice');
    const before = alice.frames.length;
    const id = 'x'.repeat(MAX_WIRE_ID_LENGTH + 1);
    await rig.server.peer('alice', 'alice').receive(addOneCommand(id));
    expect(alice.frames).toHaveLength(before);
    expect(rig.storage.dedup.size).toBe(0);
  });

  test('a signal id keeps its scope prefix but is still length bounded', () => {
    const base = {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.signal,
      ts: 1,
      payload: { type: 'room-test/ping', payload: {} },
    };
    expect(
      parseClientToServerWire({ ...base, id: 'signal:abc-123' })
    ).not.toBeNull();
    expect(
      parseClientToServerWire({
        ...base,
        id: `signal:${'x'.repeat(MAX_WIRE_ID_LENGTH)}`,
      })
    ).toBeNull();
  });

  test('ordinary client ids still commit and replay', async () => {
    const rig = await startServer();
    connectPerson(rig, 'alice');
    const id = '0b9c7f5e-1a6d-4c1e-9d3a-5f7e8c2b4a10';
    await rig.server.peer('alice', 'alice').receive(addOneCommand(id));
    await rig.server.peer('alice', 'alice').receive(addOneCommand(id));
    expect(readTally(rig.server.getCommittedState())).toBe(1);
  });
});

describe('only the room itself can act as the room', () => {
  test.each([
    ROOM_SCHEDULER_IDENTITY,
    ROOM_PRESENCE_IDENTITY,
    ROOM_SERVICE_IDENTITY,
  ])('a connection cannot register as %p', async (identity) => {
    // regression: room-connection-registers-as-system-identity
    const rig = await startServer();
    expect(() =>
      rig.server.attach({
        id: 'mallory',
        send: dropMessage,
        actor: { id: identity, clientId: 'phone' },
        ...{ grants: [] },
      })
    ).toThrow(/reserved/i);
    expect(rig.server.hasConnection('mallory')).toBe(false);
    expect(rig.server.getRoster()).toEqual([]);
  });

  test('a connection never carries the service grant, whatever the gateway sent', async () => {
    // regression: room-connection-carries-service-grant
    const seen: (readonly string[])[] = [];
    const rig = await startServer({
      authorize: async (_identity, _topic, _command, grants) => {
        seen.push(grants);
        return { ok: true };
      },
    });
    connectPerson(rig, 'mallory', [ROOM_SERVICE_GRANT, 'lead']);
    await rig.server.peer('mallory', 'mallory').receive(addOneCommand('probe'));
    expect(seen).toEqual([['lead']]);
  });

  test('a frame cannot be attributed to an identity other than its connection', async () => {
    // regression: room-frame-identity-not-bound-to-connection
    const rig = await startServer();
    connectPerson(rig, 'alice');
    connectPerson(rig, 'bob');
    expect(() =>
      rig.server.peer('alice', 'bob').receive(addOneCommand('forged'))
    ).toThrow(/identity/i);
    expect(rig.storage.entries).toHaveLength(0);
    expect(rig.storage.dedup.size).toBe(0);
  });
});

describe('a sync request costs a bounded read', () => {
  test('a welcome never loads more than one page of history', async () => {
    // regression: room-sync-loads-entire-log
    const rig = await startServer();
    const alice = connectPerson(rig, 'alice');
    const total = MAX_WELCOME_ENTRIES_PER_FRAME + 40;
    for (let i = 0; i < total; i += 1)
      await rig.server
        .peer('alice', 'alice')
        .receive(addOneCommand(`c${String(i)}`));
    rig.storage.loadRequests.length = 0;
    await rig.server.peer('alice', 'alice').receive({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.sync,
      fromSeq: 0,
    });
    expect(rig.storage.loadRequests).toEqual([
      { afterSeq: 0, limit: MAX_WELCOME_ENTRIES_PER_FRAME },
    ]);
    const welcome = framesOfKind(alice.frames, ROOM_WIRE_KIND.welcome).at(-1);
    expect(welcome).toMatchObject({ lastSeq: total });
    expect(
      isPlainRecord(welcome) ? welcome['entries'] : undefined
    ).toHaveLength(MAX_WELCOME_ENTRIES_PER_FRAME);
  });
});

describe('the room mints ids no client can send', () => {
  test('a fired schedule commits under an id outside the client id space', async () => {
    // regression: room-scheduler-id-shares-client-namespace
    const runtime = new ScheduleRuntime({ arm: () => undefined });
    await runtime.upsert({ id: 'deadline', at: 5, payload: AddOne({}) });
    const injected: string[] = [];
    await fireDueSchedules({
      runtime,
      createId: () => 'u-1',
      ctx: {
        topic: 'room:1',
        clock: { now: () => 10 },
        now: 10,
        injectCommand: async (command) => {
          injected.push(command.id);
        },
      },
    });
    expect(injected).toEqual(['schedule:u-1']);
    expect(isClientCommandId('schedule:u-1')).toBe(false);
  });
});

describe('a decided command keeps its outcome while the authority is away', () => {
  test('a dependent resending a committed command is answered committed, not refused', async () => {
    // regression: room-decided-command-refused-while-authority-away
    const rig = await startServer({
      module: {
        ...gameRoomModule,
        connections: {
          ...gameRoomModule.connections,
          view: (grants) =>
            grants.includes('lead')
              ? { mode: 'authority' }
              : { mode: 'dependent', reason: 'room authority is offline' },
        },
      },
    });
    connectPerson(rig, 'alice', ['lead']);
    const guest = connectPerson(rig, 'bob');
    await rig.server.peer('bob', 'bob').receive(addOneCommand('first'));
    rig.server.detach('alice');
    guest.frames.length = 0;
    await rig.server.peer('bob', 'bob').receive(addOneCommand('first'));
    expect(framesOfKind(guest.frames, ROOM_WIRE_KIND.rejected)).toEqual([]);
    expect(framesOfKind(guest.frames, ROOM_WIRE_KIND.committed)).toHaveLength(
      1
    );
    expect(readTally(rig.server.getCommittedState())).toBe(1);
  });
});

test('reusing a connection ID cannot transfer queued commands or close the replacement peer', async () => {
  const { server, storage } = await startServer();
  const old = server.attach({
    id: 'tab',
    actor: { id: 'alice', clientId: 'old' },
    send: () => {},
  });
  const queued = old.receive(addOneCommand('queued'));
  old.close();
  const current = server.attach({
    id: 'tab',
    actor: { id: 'bob', clientId: 'new' },
    send: () => {},
  });
  old.close();
  await queued;
  await old.receive(addOneCommand('stale'));
  expect(storage.entries).toHaveLength(0);
  await current.receive(addOneCommand('current'));
  expect(storage.entries).toHaveLength(1);
  current.close();
  server.dispose();
});
