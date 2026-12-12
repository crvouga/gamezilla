import { expect, test } from 'bun:test';
import { SpaceRoomFactory } from '@libs/spaces-client-ts/create-space-room';
import {
  SpaceDeviceControlChanged,
  SpaceDeviceRosterChanged,
} from '@libs/spaces-device-shared-ts/space-device-state';
import { CounterRoomAttr, Increment } from '@libs/spaces-shared-ts/counter';
import {
  SpaceDeviceCommand,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { SpaceOpenSessionStore } from '@libs/spaces-shared-ts/space-open-session-store';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { createSessionIdentityPort } from '@pkgs/uuid-shared-ts/session-identity';
import { queueTransport } from './space-queue-transport';

function persistentIdentities() {
  const values = new Map<string, string>();
  return createSessionIdentityPort({
    storage: {
      read: async (key) => values.get(key) ?? null,
      write: async (key, value) => {
        if (value === null) values.delete(key);
        else values.set(key, value);
      },
    },
  });
}

async function offlinePhone(createId: CreateId, phone: string) {
  const kv = new KvImplInMemory();
  const keys = keyValueRoomClientKeywords('space', phone);
  const storage = new KeyValueClientRoomStorage(kv, keys.committed, keys.queue);
  await storage.appendCommitted([
    {
      seq: 1,
      event: SpaceDeviceRosterChanged({
        roster: [
          { id: 'alice', clientId: phone },
          { id: 'alice', clientId: 'follower' },
        ],
      }),
    },
    {
      seq: 2,
      event: SpaceDeviceControlChanged({
        memberId: 'alice',
        clientId: phone,
        token: 'first',
      }),
    },
  ]);
  const time = createHarnessClock();
  const module = createSpaceModule(assertRoomModuleName('space'), [], {
    now: time.clock.now,
    random: () => 0,
    authority: false,
  });
  const factory = new SpaceRoomFactory(time.clock, time.timers, createId);
  const open = (
    clientId: string,
    transport: ClientTransport = {
      isConnected: false,
      connect: () => {},
      sendJson: () => {},
      subscribe: () => () => {},
      onHandlers: () => () => {},
      destroy: () => {},
    }
  ) =>
    factory.create({
      spaceId: 'space',
      module,
      kv,
      myId: 'alice',
      hostsSpace: true,
      transport,
      clientId: () => clientId,
    });
  const storageFor = (clientId?: string) => {
    const scoped = keyValueRoomClientKeywords('space', clientId);
    return new KeyValueClientRoomStorage(kv, scoped.committed, scoped.queue);
  };
  return { storage, open, storageFor };
}

test('an offline controlling phone reopens with cached ownership and unchanged queued envelopes', async () => {
  const identities = persistentIdentities();
  let serial = 0;
  const createId = () => `id-${String(++serial)}`;
  const sessions = new SpaceOpenSessionStore(createId, identities);
  const phone = await sessions.getOrCreate('space', 'phone-install');
  const { storage, open } = await offlinePhone(createId, phone);
  const first = await open(phone);
  expect(first.command(Increment({})).id).not.toBeNull();
  await first.persistence.flush();
  const queued = await storage.loadQueued();
  expect(queued).toHaveLength(1);
  const command = queued[0];
  if (command === undefined) throw new Error('missing queued command');
  expect(SpaceDeviceCommand.is(command.payload)).toBe(true);
  first.close();
  sessions.dispose();

  const reopenedSessions = new SpaceOpenSessionStore(createId, identities);
  const recovered = await reopenedSessions.getOrCreate(
    'space',
    'phone-install'
  );
  expect(recovered).toBe(phone);
  expect(
    await reopenedSessions.getOrCreate('space', 'laptop-install')
  ).not.toBe(phone);
  const reopened = await open(recovered);
  try {
    expect(CounterRoomAttr.count.from(reopened.state.read())).toBe(1);
    expect(await storage.loadQueued()).toEqual(queued);
    expect(reopened.command(Increment({})).id).not.toBeNull();
    await reopened.persistence.flush();
    expect(CounterRoomAttr.count.from(reopened.state.read())).toBe(2);
    expect(await storage.loadQueued()).toHaveLength(2);
  } finally {
    reopened.close();
    reopenedSessions.dispose();
  }
});

test('tabs sharing Kv cannot load, resend or overwrite another device queue, and its owner replays originals', async () => {
  let serial = 0;
  const { storage, storageFor, open } = await offlinePhone(
    () => `id-${String(++serial)}`,
    'owner'
  );
  const owner = await open('owner');
  owner.command(Increment({}));
  await owner.persistence.flush();
  const pending = await storage.loadQueued();
  expect(pending).toHaveLength(1);
  owner.close();
  const wire = queueTransport();
  const follower = await open('follower', wire.transport);
  try {
    expect(CounterRoomAttr.count.from(follower.state.read())).toBe(0);
    wire.welcome();
    expect(wire.sent).toEqual([]);
    const claim = follower.command(
      UseSpaceDevice({ clientId: 'follower', expectedToken: 'first' })
    ).id;
    if (claim === null) throw new Error('missing follower claim');
    await follower.persistence.flush();
    expect(await storageFor('follower').loadQueued()).toHaveLength(1);
    expect(await storage.loadQueued()).toEqual(pending);
    wire.acknowledge(claim);
    await follower.persistence.flush();
    expect(await storageFor('follower').loadQueued()).toEqual([]);
    expect(await storage.loadQueued()).toEqual(pending);
  } finally {
    follower.close();
  }
  const replay = queueTransport();
  const reopened = await open('owner', replay.transport);
  try {
    expect(CounterRoomAttr.count.from(reopened.state.read())).toBe(1);
    replay.welcome();
    expect(replay.sent).toEqual(
      pending.map((command) => ({ v: 1, kind: 'command', ...command }))
    );
    expect(await storage.loadQueued()).toEqual(pending);
  } finally {
    reopened.close();
  }
});

test('legacy queues copy only matching wrapped envelopes once and retain ambiguous and other-device work', async () => {
  const { storage, storageFor, open } = await offlinePhone(
    () => 'new-id',
    'owner'
  );
  const legacy = storageFor();
  const pending = [
    {
      id: 'owner-command',
      ts: 12,
      payload: SpaceDeviceCommand({
        clientId: 'owner',
        token: 'first',
        command: Increment({}),
      }),
    },
    {
      id: 'other-command',
      ts: 13,
      payload: SpaceDeviceCommand({
        clientId: 'other',
        token: 'other-token',
        command: Increment({}),
      }),
    },
    { id: 'ambiguous-command', ts: 14, payload: Increment({}) },
  ];
  await legacy.saveQueued(pending);
  const follower = await open('follower');
  expect(await storageFor('follower').loadQueued()).toEqual([]);
  expect(await legacy.loadQueued()).toEqual(pending);
  follower.close();
  const wire = queueTransport();
  const owner = await open('owner', wire.transport);
  try {
    expect(CounterRoomAttr.count.from(owner.state.read())).toBe(1);
    expect(await storage.loadQueued()).toEqual(pending.slice(0, 1));
    wire.welcome();
    expect(wire.sent).toEqual([{ v: 1, kind: 'command', ...pending[0] }]);
    wire.acknowledge('owner-command');
    await owner.persistence.flush();
    expect(await storage.loadQueued()).toEqual([]);
  } finally {
    owner.close();
  }
  const reopened = await open('owner');
  expect(await storage.loadQueued()).toEqual([]);
  expect(CounterRoomAttr.count.from(reopened.state.read())).toBe(0);
  expect(await legacy.loadQueued()).toEqual(pending);
  reopened.close();
});

test('away presence reopens the same durable device queue', async () => {
  const { storage, open } = await offlinePhone(() => 'command-id', 'owner');
  const owner = await open('owner');
  owner.command(Increment({}));
  await owner.persistence.flush();
  const pending = await storage.loadQueued();
  expect(pending).toHaveLength(1);
  owner.close();
  const awayWire = queueTransport();
  const away = await open('away:owner', awayWire.transport);
  awayWire.welcome();
  expect(awayWire.sent).toEqual(
    pending.map((command) => ({ v: 1, kind: 'command', ...command }))
  );
  await away.persistence.flush();
  expect(await storage.loadQueued()).toEqual(pending);
  away.close();
});
