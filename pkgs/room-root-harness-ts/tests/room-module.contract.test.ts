import { expect, test } from 'bun:test';
import {
  AddOne,
  gameRoomModule,
  readTally,
} from '@pkgs/room-root-harness-ts/game-room';
import { defineRoom } from '@pkgs/room-root-shared-ts/module';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { connectPerson, framesOfKind, startServer } from './server-rig';

const tally = {
  name: 'game-room',
  commands: {
    initialState: gameRoomModule.commands.initialState,
    handleCommand: gameRoomModule.commands.handleCommand,
    applyEvent: gameRoomModule.commands.applyEvent,
  },
};

test('the shared definition supplies canonical hashing and needs no runtime for turns', async () => {
  const module = defineRoom(tally);
  const rig = await startServer({ module });
  try {
    await rig.server.injectCommand({
      id: 'turn',
      payload: AddOne({}),
      identity: 'alice',
    });
    const state = rig.server.getCommittedState();
    expect(readTally(state)).toBe(1);
    expect(module.commands.hash(state)).toBe(
      gameRoomModule.commands.hash(state)
    );
    expect(module.effects.recover(state)).toEqual([]);
    expect(module.live?.start).toBeUndefined();
    expect(() => defineRoom({ ...tally, name: 'bad/name' })).toThrow();
  } finally {
    rig.server.dispose();
  }
});

test('runtime inputs commit through the same rules and preserve custom recovery and hashing', async () => {
  const updates: number[] = [];
  const errors: unknown[] = [];
  const module = defineRoom({
    ...gameRoomModule,
    live: {
      start: (ports) => ({
        dispose() {},
        receiveSignal: (command) => {
          void ports
            .commitCommand(command.id, command.payload)
            .catch(errors.push.bind(errors));
          return null;
        },
        stateChanged: (state) => updates.push(readTally(state)),
      }),
    },
  });
  const rig = await startServer({ module });
  try {
    connectPerson(rig, 'alice');
    await rig.server.handleClientMessage('alice', 'alice', {
      v: WIRE_VERSION,
      kind: 'signal',
      id: 'runtime-command',
      ts: 0,
      payload: AddOne({}),
    });
    expect(readTally(await rig.server.readCommittedState())).toBe(1);
    expect(updates).toEqual([0, 1]);
    expect(rig.storage.entries).toHaveLength(1);
    expect(errors).toEqual([]);
    expect(module.effects.recover).toBe(gameRoomModule.effects.recover);
    expect(module.commands.hash).toBe(gameRoomModule.commands.hash);
  } finally {
    rig.server.dispose();
  }
});

test('the host owns runtime replacement and disposes each instance once', async () => {
  const lifecycle: string[] = [];
  let generation = 0;
  const rig = await startServer({
    module: defineRoom({
      ...gameRoomModule,
      live: {
        start: () => {
          const id = ++generation;
          return {
            receiveSignal: () => ({
              type: ROOM_ERROR_TYPE.invalidCommand,
              reason: 'unsupported',
            }),
            stateChanged: (state) =>
              lifecycle.push(`${id}:state:${readTally(state)}`),
            dispose: () => lifecycle.push(`${id}:dispose`),
          };
        },
      },
    }),
  });
  const alice = connectPerson(rig, 'alice');
  try {
    await rig.server.handleClientMessage('alice', 'alice', {
      v: WIRE_VERSION,
      kind: 'signal',
      id: 'unsupported',
      ts: 0,
      payload: AddOne({}),
    });
    expect(framesOfKind(alice.frames, 'rejected')[0]).toMatchObject({
      error: { type: ROOM_ERROR_TYPE.invalidCommand },
    });
    await rig.server.hydrateFromStorage();
  } finally {
    rig.server.dispose();
    rig.server.dispose();
  }
  expect(lifecycle).toEqual([
    '1:state:0',
    '1:dispose',
    '2:state:0',
    '2:dispose',
  ]);
});

test('host handlers take precedence and remaining recovered effects reach the room', async () => {
  const calls: string[] = [];
  const module = defineRoom({
    ...tally,
    effects: {
      recover: () => [AddOne({}), AddOne({})],
      handlers: [
        {
          apply: () => {
            calls.push('room');
            return true;
          },
        },
      ],
    },
  });
  const rig = await startServer({
    module,
    effectHandlers: [
      {
        apply: () => {
          calls.push('host');
          return calls.length === 1;
        },
      },
    ],
  });
  try {
    expect(calls).toEqual(['host', 'host', 'room']);
  } finally {
    rig.server.dispose();
  }
});
