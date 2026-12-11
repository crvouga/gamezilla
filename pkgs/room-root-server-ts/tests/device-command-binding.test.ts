import { expect, test } from 'bun:test';
import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import type {
  CommandFrame,
  RoomConnection,
} from '@pkgs/room-root-shared-ts/room-server-types';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type { RoomActor, RoomCommand } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { processRoomCommand } from '../src/room-server-command';
import { changedPresence } from '../src/room-server-connections';
import { RoomPresenceSync } from '../src/room-server-presence';
import { receiveRoomSignal } from '../src/room-server-signals';

const message = createMessageNamespace('test')(
  'input',
  (value): value is { clientId: string } =>
    typeof value === 'object' && value !== null
);
const connection: RoomConnection = {
  id: 'socket',
  actor: { id: 'alice', clientId: 'authenticated-device' },
  grants: [],
  view: { mode: 'full' },
  send: () => {},
};
const storage: RoomStorage = {
  loadLiveCheckpoint: async () => null,
  replaceLiveCheckpoint: async () => false,
  eraseIdentity: async () => {},
  loadEventsAfter: async () => [],
  getLastSeq: async () => 0,
  commitCommand: async () => {},
  getDedupOutcome: async () => null,
  putDedupOutcome: async () => {},
};

test('command metadata is stamped from connection, never wire or payload clientId', async () => {
  const seen: RoomCommand[] = [];
  const parsed: CommandFrame & { clientId: string } = {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id: 'command',
    ts: 0,
    clientId: 'forged',
    payload: message({ clientId: 'forged' }),
  };
  await processRoomCommand({
    connection,
    connections: new Map([[connection.id, connection]]),
    storage,
    topic: 'test:one',
    parsed,
    now: () => 1,
    view: () => (entries) => entries,
    authorize: async (command) => {
      seen.push(command);
      return null;
    },
    handle: (command) => {
      seen.push(command);
      return { ok: true, events: [] };
    },
    reject: async () => {
      throw new Error('unexpected rejection');
    },
    commit: async () => {},
  });
  expect(seen).toHaveLength(2);
  expect(seen.map((command) => command.clientId)).toEqual([
    'authenticated-device',
    'authenticated-device',
  ]);
  expect(seen[0]?.payload).toEqual(message({ clientId: 'forged' }));
});

test('signals stamp connection metadata before both authorization and runtime dispatch', async () => {
  const seen: RoomCommand[] = [];
  await receiveRoomSignal({
    connection,
    connections: new Map([[connection.id, connection]]),
    identity: 'alice',
    now: () => 1,
    command: {
      id: 'signal',
      ts: 1,
      clientId: 'forged',
      payload: message({ clientId: 'forged' }),
    },
    authorize: async (command) => {
      seen.push(command);
      return null;
    },
    handler: (command) => {
      seen.push(command);
      return null;
    },
    live: true,
  });
  expect(seen).toHaveLength(2);
  expect(seen.map((command) => command.clientId)).toEqual([
    'authenticated-device',
    'authenticated-device',
  ]);
});

test('presence key changes when only devices change and ignores roster ordering', () => {
  const first = changedPresence('[]', [{ id: 'alice', clientId: 'first' }]);
  expect(first).not.toBeNull();
  const second = changedPresence(first?.key ?? '', [
    { id: 'alice', clientId: 'first' },
    { id: 'alice', clientId: 'second' },
  ]);
  expect(second?.present).toEqual(['alice']);
  expect(
    changedPresence(second?.key ?? '', [
      { id: 'alice', clientId: 'second' },
      { id: 'alice', clientId: 'first' },
    ])
  ).toBeNull();
});

test('presence callback receives device roster without altering member presence', async () => {
  let roster: readonly RoomActor[] = [{ id: 'alice', clientId: 'first' }];
  const observed: {
    present: readonly string[];
    roster: readonly RoomActor[] | undefined;
  }[] = [];
  let pending = Promise.resolve();
  const sync = new RoomPresenceSync({
    module: {
      presenceCommand: (_state, present, actors) => {
        observed.push({ present, roster: actors });
        return null;
      },
    },
    state: () => ({}),
    roster: () => roster,
    now: () => 1,
    identity: 'presence',
    enqueue: (work) => {
      const next = pending.then(work);
      pending = next.then(() => {});
      return next;
    },
    inject: async () => ({ ok: true, state: {} }),
  });
  sync.note();
  await pending;
  roster = [...roster, { id: 'alice', clientId: 'second' }];
  sync.note();
  await pending;
  expect(observed).toHaveLength(2);
  expect(observed[1]).toEqual({ present: ['alice'], roster });
});
