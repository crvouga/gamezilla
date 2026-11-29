import { expect, test } from 'bun:test';
import { readTally } from '@pkgs/room-root-harness-ts/game-room';
import { rejectedFrame } from '@pkgs/room-root-shared-ts/room-server-types';
import {
  ROOM_ERROR_TYPE,
  sessionExpired,
} from '@pkgs/room-root-shared-ts/types';
import {
  change,
  commandId,
  openClient,
  sentCommands,
  welcome,
} from './client-rig';
import {
  addOneCommand,
  connectPerson,
  framesOfKind,
  startServer,
} from './server-rig';

// regression: synthetic-user-room-session-not-renewed
test('a command refused for a lapsed session leaves no verdict and is accepted once its device is admitted again', async () => {
  const rig = await startServer();
  const lapsed = connectPerson(rig, 'alice', ['session-until:0']);
  await rig.server.handleClientMessage('alice', 'alice', addOneCommand('c1'));
  expect(framesOfKind(lapsed.frames, 'rejected')).toEqual([
    rejectedFrame('c1', sessionExpired()),
  ]);
  expect(rig.storage.dedup.size).toBe(0);
  rig.server.unregisterConnection('alice');
  const admitted = connectPerson(rig, 'alice', [
    `session-until:${Number.MAX_SAFE_INTEGER}`,
  ]);
  await rig.server.handleClientMessage('alice', 'alice', addOneCommand('c1'));
  expect(framesOfKind(admitted.frames, 'committed')).toHaveLength(1);
  expect(readTally(rig.server.getCommittedState())).toBe(1);
});

test('a command refused for what it is keeps its verdict, lapsed session or not', async () => {
  const rig = await startServer({
    authorize: async () => ({ ok: false, reason: 'watching only' }),
  });
  const lapsed = connectPerson(rig, 'alice', ['session-until:0']);
  await rig.server.handleClientMessage('alice', 'alice', addOneCommand('c1'));
  expect(framesOfKind(lapsed.frames, 'rejected')).toEqual([
    rejectedFrame('c1', {
      type: ROOM_ERROR_TYPE.unauthorized,
      reason: 'watching only',
    }),
  ]);
  expect(rig.storage.dedup.size).toBe(1);
});

// regression: synthetic-user-room-session-not-renewed
test('a device refused for a lapsed session opens its connection afresh and sends the command once more', async () => {
  const rig = await openClient();
  rig.transport.connect();
  rig.transport.deliver(welcome([]));
  change(rig, 1);
  const id = commandId(rig, 1);
  rig.transport.deliver(rejectedFrame(id, sessionExpired()));
  // Not a verdict: nothing is undone or reported, and it asks to be admitted.
  expect(rig.transport.reconnects).toBe(1);
  expect(rig.room.getPendingQueueIds()).toEqual([id]);
  expect(rig.errors).toEqual([]);
  expect(readTally(rig.room.getSnapshot())).toBe(1);
  // Admitted again, the same command goes out once more.
  rig.transport.deliver(welcome([]));
  expect(sentCommands(rig).map((sent) => sent.id)).toEqual([id, id]);
});

test('a connection opened afresh that is called expired again at once keeps its refusal', async () => {
  const rig = await openClient();
  rig.transport.connect();
  rig.transport.deliver(welcome([]));
  change(rig, 1);
  const id = commandId(rig, 1);
  rig.transport.deliver(rejectedFrame(id, sessionExpired()));
  rig.transport.deliver(welcome([]));
  rig.transport.deliver(rejectedFrame(id, sessionExpired()));
  expect(rig.transport.reconnects).toBe(1);
  expect(rig.room.getPendingQueueIds()).toEqual([]);
  expect(rig.errors).toEqual([sessionExpired()]);
});
