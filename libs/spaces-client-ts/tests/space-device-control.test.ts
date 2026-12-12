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
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';
import { ROOM_PRESENCE_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';

async function device(clientId: string, seeded = true) {
  const time = createHarnessClock();
  const kv = new KvImplInMemory();
  const keys = keyValueRoomClientKeywords('space', clientId);
  const storage = new KeyValueClientRoomStorage(kv, keys.committed, keys.queue);
  if (seeded)
    await storage.appendCommitted([
      {
        seq: 1,
        event: SpaceDeviceRosterChanged({
          roster: [
            { id: 'alice', clientId: 'phone' },
            { id: 'alice', clientId: 'laptop' },
          ],
        }),
      },
      {
        seq: 2,
        event: SpaceDeviceControlChanged({
          memberId: 'alice',
          clientId: 'phone',
          token: 'first',
        }),
      },
    ]);
  const transport: ClientTransport = {
    isConnected: false,
    connect: () => {},
    sendJson: () => {},
    subscribe: () => () => {},
    onHandlers: () => () => {},
    destroy: () => {},
  };
  let ids = 0;
  const module = createSpaceModule(assertRoomModuleName('space'), [], {
    now: time.clock.now,
    random: () => 0,
    authority: false,
  });
  const factory = new SpaceRoomFactory(
    time.clock,
    time.timers,
    () => `id-${String(++ids)}`
  );
  const room = await factory.create({
    spaceId: 'space',
    module,
    kv,
    myId: 'alice',
    hostsSpace: true,
    transport,
    clientId: () => clientId,
  });
  return { room, storage, module };
}

test('an offline follower cannot change the board or queue a takeover', async () => {
  const { room, storage } = await device('laptop');
  try {
    expect(room.dispatch(Increment({}))).toBeNull();
    expect(
      room.dispatch(
        UseSpaceDevice({ clientId: 'laptop', expectedToken: 'first' })
      )
    ).toBeNull();
    expect(CounterRoomAttr.count.from(room.getSnapshot())).toBe(0);
    await room.flushIo();
    expect(await storage.loadQueued()).toEqual([]);
  } finally {
    room.destroy();
  }
});

test('offline controlling work retains its old token after the device later regains control', async () => {
  const { room, storage, module } = await device('phone');
  try {
    expect(room.dispatch(Increment({}))).not.toBeNull();
    expect(CounterRoomAttr.count.from(room.getSnapshot())).toBe(1);
    await room.flushIo();
    const queued = (await storage.loadQueued())[0];
    if (queued === undefined) throw new Error('missing queued command');
    expect(SpaceDeviceCommand.is(queued.payload)).toBe(true);
    const latest = module.commands.applyEvent(
      room.getSnapshot(),
      SpaceDeviceControlChanged({
        memberId: 'alice',
        clientId: 'phone',
        token: 'third',
      })
    );
    const result = module.commands.handleCommand(
      latest,
      { ...queued, clientId: 'phone' },
      'alice'
    );
    expect(result.ok).toBe(false);
    expect(CounterRoomAttr.count.from(latest)).toBe(1);
  } finally {
    room.destroy();
  }
});

test('a game changed before its first connection is adopted only by its first controlling device', async () => {
  const { room, storage } = await device('phone', false);
  try {
    expect(room.dispatch(Increment({}))).not.toBeNull();
    await room.flushIo();
    const queued = (await storage.loadQueued())[0];
    if (!queued) throw new Error('missing offline change');
    const server = createSpaceModule(assertRoomModuleName('space'), [], {
      now: () => 0,
      random: () => 0,
      authority: true,
    });
    let state = server.commands.initialState();
    const payload = server.connections.presenceCommand?.(
      state,
      ['alice'],
      [{ id: 'alice', clientId: 'phone' }]
    );
    if (!payload) throw new Error('missing initial presence');
    const presence = server.commands.handleCommand(
      state,
      { id: 'server-presence', ts: 0, payload },
      ROOM_PRESENCE_IDENTITY
    );
    if (!presence.ok) throw new Error('presence refused');
    for (const event of presence.events)
      state = server.commands.applyEvent(state, event);
    const accepted = server.commands.handleCommand(
      state,
      { ...queued, clientId: 'phone' },
      'alice'
    );
    expect(accepted.ok).toBe(true);
    if (accepted.ok)
      for (const event of accepted.events)
        state = server.commands.applyEvent(state, event);
    expect(CounterRoomAttr.count.from(state)).toBe(1);
    const changed = server.commands.applyEvent(
      state,
      SpaceDeviceControlChanged({
        memberId: 'alice',
        clientId: 'phone',
        token: 'after-handoff',
      })
    );
    expect(
      server.commands.handleCommand(
        changed,
        { ...queued, clientId: 'phone' },
        'alice'
      ).ok
    ).toBe(false);
  } finally {
    room.destroy();
  }
});
