import { expect, test } from 'bun:test';
import { AddOne, TakeOne } from '@pkgs/room-root-harness-ts/game-room';
import { RoomCacheInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { committed, openClient, tallyEntry, welcome } from './client-rig';

// regression: room-overlapping-command-results
test('a refused choice and an overlapping accepted choice receive separate server results', async () => {
  const rig = await openClient();
  rig.transport.deliver(welcome([]));
  const first = rig.room.command(TakeOne({}));
  const second = rig.room.command(AddOne({}));
  const refused = first.id;
  const accepted = second.id;
  expect(refused).not.toBeNull();
  expect(accepted).not.toBeNull();
  if (refused === null || accepted === null)
    throw new Error('commands could not be dispatched');
  const error = {
    type: ROOM_ERROR_TYPE.unauthorized,
    reason: 'turned away',
  } as const;
  rig.transport.deliver({
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.rejected,
    commandId: refused,
    error,
  });
  rig.transport.deliver(
    committed([tallyEntry(1, 'alice', 1)], accepted ?? undefined)
  );
  expect(await first.wait()).toEqual({
    kind: 'refused',
    source: 'server',
    error,
  });
  const result = await second.wait();
  expect(result).toEqual({
    kind: 'committed',
    entries: [tallyEntry(1, 'alice', 1)],
    throughSeq: 1,
  });
  rig.transport.deliver(committed([], accepted));
  expect(await second.wait()).toBe(result);
  rig.room.close();
});

test('a deadline or abort only ends that wait, including a gap followed by dedup replay', async () => {
  const { room, transport, fireTimers } = await openClient();
  transport.deliver(welcome([]));
  const receipt = room.command(AddOne({}));
  if (!receipt.id) throw new Error('local refusal');
  const timeout = receipt.wait({ timeoutMs: 10 });
  const abort = new AbortController();
  const cancelled = receipt.wait({ signal: abort.signal });
  const final = receipt.wait();
  const batch = [tallyEntry(2, 'alice', 1)];
  transport.deliver(committed(batch, receipt.id));
  expect(room.status.read().isSynced).toBe(false);
  abort.abort();
  fireTimers();
  expect(await timeout).toEqual({ kind: 'unknown', reason: 'timeout' });
  expect(await cancelled).toEqual({ kind: 'unknown', reason: 'aborted' });
  transport.deliver(welcome([tallyEntry(1, 'bob', 1), ...batch]));
  transport.deliver(committed(batch, receipt.id));
  expect(await final).toEqual({
    kind: 'committed',
    throughSeq: 2,
    entries: batch,
  });
  expect(await receipt.wait()).toBe(await final);
  expect(room.diagnostics.pendingIds()).toEqual([]);
  room.close();
});

test('a synchronous zero-event reply is available before any wait', async () => {
  const { room, transport } = await openClient();
  transport.deliver(welcome([]));
  transport.onSend = (frame) => {
    if (
      typeof frame === 'object' &&
      frame !== null &&
      'id' in frame &&
      typeof frame.id === 'string'
    )
      transport.deliver(committed([], frame.id));
  };
  const receipt = room.command(AddOne({}));
  expect(await receipt.wait()).toEqual({
    kind: 'committed',
    entries: [],
    throughSeq: 0,
  });
  expect(room.diagnostics.pendingIds()).toEqual([]);
  room.close();
});

test('closing resolves outstanding receipts and rejects readiness without a timer', async () => {
  const { room } = await openClient();
  const pending = room.command(AddOne({})).wait();
  const ready = room.whenReady();
  room.close();
  await expect(ready).rejects.toThrow('closed');
  expect(await pending).toEqual({ kind: 'unknown', reason: 'closed' });
  expect(await room.command(AddOne({})).wait()).toMatchObject({
    kind: 'refused',
    source: 'local',
  });
});

test('a cache invalidation invalidates pending receipts', async () => {
  const { room, transport } = await openClient();
  transport.deliver(welcome([]));
  const pending = room.command(AddOne({})).wait();
  transport.deliver(committed([{ seq: 1, event: RoomCacheInvalidated({}) }]));
  expect(await pending).toEqual({ kind: 'unknown', reason: 'invalidated' });
  room.close();
});

test('a partial replay applies only new entries and settles before a watcher closes the room', async () => {
  const { room, transport } = await openClient();
  const batch = [tallyEntry(1, 'bob', 1), tallyEntry(2, 'alice', 1)];
  transport.deliver(welcome(batch.slice(0, 1)));
  const receipt = room.command(AddOne({}));
  if (!receipt.id) throw new Error('local refusal');
  room.confirmed.watch(() => room.close());
  transport.deliver(committed(batch, receipt.id));
  expect(await receipt.wait()).toEqual({
    kind: 'committed',
    entries: batch,
    throughSeq: 2,
  });
  expect(room.history.read()).toEqual(batch);
  expect(room.status.read().closed).toBe(true);
});
