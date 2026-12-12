import { afterEach, describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { AddOne, readTally } from '@pkgs/room-root-harness-ts/game-room';
import { MAX_PENDING_OUTBOUND_COMMANDS } from '@pkgs/room-root-shared-ts/bounds';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import type { ClientRig } from './client-rig';
import {
  ACTOR,
  change,
  commandId,
  committed,
  nextSeq,
  openClient,
  sentCommands,
  tallyEntry,
  welcome,
} from './client-rig';
import { CountingClientStorage } from './memory-storage';

const open: ClientRig[] = [];

afterEach(() => {
  for (const rig of open.splice(0)) rig.room.close();
});

async function openRoom(storage?: CountingClientStorage): Promise<ClientRig> {
  const rig = await openClient(storage);
  open.push(rig);
  return rig;
}

function addOnes(rig: ClientRig, times: number): void {
  for (let i = 0; i < times; i += 1) change(rig, 1);
}

function tally(rig: ClientRig): number {
  return readTally(rig.room.state.read());
}

async function syncedWith(
  bobChanges: readonly number[] = []
): Promise<ClientRig> {
  const rig = await openRoom();
  rig.transport.deliver(
    welcome(bobChanges.map((by, i) => tallyEntry(i + 1, 'bob', by)))
  );
  return rig;
}

function commitPredicted(rig: ClientRig, n: number): void {
  const by = rig.changes[n - 1];
  if (by === undefined) throw new Error(`alice made no change ${n}`);
  rig.transport.deliver(
    committed([tallyEntry(nextSeq(rig), 'alice', by)], commandId(rig, n))
  );
}

function commitOther(rig: ClientRig, person: string, by: number): void {
  rig.transport.deliver(committed([tallyEntry(nextSeq(rig), person, by)]));
}

function isSynced(rig: ClientRig): boolean {
  return rig.room.status.read().isSynced;
}

function lastSyncRequest(rig: ClientRig): unknown {
  return rig.transport.sent.at(-1);
}

function syncFrom(fromSeq: number) {
  return { v: WIRE_VERSION, kind: 'sync', fromSeq };
}

function settled(wait: Promise<unknown>): Promise<unknown> {
  return wait.then(
    () => 'ok',
    (error: unknown) => error
  );
}

// regression: room-notify-reactive-resubscribe
test('replacing a subscription during notification waits for the next room change', async () => {
  const rig = await openRoom();
  let notifications = 0;
  let unsubscribe: (() => void) | undefined;
  const self: { listener: (() => void) | null } = { listener: null };
  const listener = (): void => {
    notifications += 1;
    if (notifications < 3) {
      unsubscribe?.();
      unsubscribe = rig.room.status.watch(present(self.listener, 'listener'));
    }
  };
  self.listener = listener;
  unsubscribe = rig.room.status.watch(listener);
  rig.transport.deliver(welcome([]));
  expect(notifications).toBe(1);
  rig.transport.close();
  expect(notifications).toBe(2);
  unsubscribe();
  rig.transport.deliver(committed([tallyEntry(2, 'bob', 1)]));
  expect(notifications).toBe(2);
});

test('a listener removed during notification does not receive that room change', async () => {
  const rig = await openRoom();
  let notifications = 0;
  let unsubscribe: (() => void) | undefined;
  rig.room.status.watch(() => unsubscribe?.());
  unsubscribe = rig.room.status.watch(() => {
    notifications += 1;
  });
  rig.transport.deliver(welcome([]));
  expect(notifications).toBe(0);
});

describe('room client: syncs before it sends', () => {
  test('opening a room asks to sync from sequence number 0', async () => {
    const rig = await openRoom();
    expect(lastSyncRequest(rig)).toEqual(syncFrom(0));
  });

  test('a change before the welcome shows at once but is not sent', async () => {
    const rig = await openRoom();
    change(rig, 1);
    expect(tally(rig)).toBe(1);
    expect(isSynced(rig)).toBe(false);
    expect(sentCommands(rig)).toHaveLength(0);
  });

  test('the welcome syncs the room, sends what waited, and stores the queue', async () => {
    const rig = await openRoom();
    change(rig, 1);
    rig.transport.deliver(welcome([]));
    await rig.room.persistence.flush();
    expect(isSynced(rig)).toBe(true);
    expect(sentCommands(rig)).toHaveLength(1);
    expect(rig.storage.queue.map((q) => q.id)).toEqual([
      ...rig.room.diagnostics.pendingIds(),
    ]);
  });

  test('whenReady fails with a timeout when its timer fires', async () => {
    const rig = await openRoom();
    const wait = settled(rig.room.whenReady({ timeoutMs: 10 }));
    rig.fireTimers();
    const outcome = await wait;
    expect(outcome).toBeInstanceOf(Error);
    expect(outcome instanceof Error ? outcome.message : '').toContain(
      'timeout'
    );
  });

  test('whenReady resolves when the welcome arrives', async () => {
    const rig = await openRoom();
    const wait = settled(rig.room.whenReady({ timeoutMs: 10 }));
    rig.transport.deliver(welcome([]));
    expect(await wait).toBe('ok');
  });
});

describe('room client: pending commands replay on the committed log', () => {
  test('a commit matching the prediction replays nothing and keeps the snapshot', async () => {
    const rig = await syncedWith();
    addOnes(rig, 3);
    const handles = rig.handles();
    const snapshot = rig.room.state.read();
    commitPredicted(rig, 1);
    expect(rig.handles() - handles).toBe(0);
    expect(rig.room.state.read()).toBe(snapshot);
    expect(rig.room.diagnostics.pendingIds()).toHaveLength(2);
    expect(rig.room.diagnostics.sequence()).toBe(1);
  });

  test("someone else's commit replays the pending commands on top", async () => {
    const rig = await syncedWith();
    addOnes(rig, 3);
    commitPredicted(rig, 1);
    const handles = rig.handles();
    commitOther(rig, 'bob', 9);
    expect(rig.handles() - handles).toBe(2);
    expect(tally(rig)).toBe(12);
  });

  test('a commit that differs from the prediction replays the pending commands', async () => {
    const rig = await syncedWith();
    addOnes(rig, 3);
    commitPredicted(rig, 1);
    commitOther(rig, 'bob', 9);
    const handles = rig.handles();
    rig.transport.deliver(
      committed([tallyEntry(nextSeq(rig), 'alice', -1)], commandId(rig, 2))
    );
    expect(rig.handles() - handles).toBe(1);
    expect(tally(rig)).toBe(10);
  });

  test('a rejected command is dropped and its error reported and shown', async () => {
    const rig = await syncedWith();
    change(rig, 1);
    rig.transport.deliver({
      v: WIRE_VERSION,
      kind: 'rejected',
      commandId: commandId(rig, 1),
      error: { type: ROOM_ERROR_TYPE.conflict, reason: 'nope' },
    });
    const conflict = { type: ROOM_ERROR_TYPE.conflict, reason: 'nope' };
    expect(tally(rig)).toBe(0);
    expect(rig.errors).toEqual([conflict]);
    expect(rig.room.status.read().lastError).toEqual(conflict);
  });

  test('the outbound queue is bounded and reports rate-limited past it', async () => {
    const rig = await openRoom();
    addOnes(rig, MAX_PENDING_OUTBOUND_COMMANDS + 1);
    expect(rig.errors.at(-1)).toEqual({ type: ROOM_ERROR_TYPE.rateLimited });
    expect(rig.room.diagnostics.pendingIds()).toHaveLength(
      MAX_PENDING_OUTBOUND_COMMANDS
    );
  });
});

describe('room client: snapshots and logs change identity only when they change', () => {
  test('subsequent rosters leave the snapshot object as it was', async () => {
    const rig = await syncedWith();
    rig.transport.deliver({ v: WIRE_VERSION, kind: 'roster', clients: [] });
    const snapshot = rig.room.state.read();
    rig.transport.deliver({
      v: WIRE_VERSION,
      kind: 'roster',
      clients: [ACTOR],
    });
    expect(rig.room.state.read()).toBe(snapshot);
    expect(rig.room.roster.read()).toEqual([ACTOR]);
  });

  test('a commit gives a new snapshot object', async () => {
    const rig = await syncedWith();
    const snapshot = rig.room.state.read();
    commitOther(rig, 'bob', 1);
    expect(rig.room.state.read()).not.toBe(snapshot);
  });

  test('reading an unchanged log twice gives the same array', async () => {
    const rig = await syncedWith([1]);
    const log = rig.room.history.read();
    expect(log).toHaveLength(1);
    expect(rig.room.history.read()).toBe(log);
  });

  test('a commit gives a new log array and leaves the old one alone', async () => {
    const rig = await syncedWith([1]);
    const earlier = rig.room.history.read();
    commitOther(rig, 'bob', 2);
    const log = rig.room.history.read();
    expect(log).not.toBe(earlier);
    expect(log.map((e) => e.seq)).toEqual([1, 2]);
    expect(earlier).toHaveLength(1);
  });
});

describe('room client: device storage', () => {
  test('storage only appends, in batches, and keeps no acknowledged command', async () => {
    const rig = await syncedWith([1, 2]);
    change(rig, 1);
    commitPredicted(rig, 1);
    commitOther(rig, 'bob', 3);
    await rig.room.persistence.flush();
    expect(rig.storage.entries.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(rig.storage.appendedEntries).toBe(4);
    expect(rig.storage.resets).toBe(0);
    expect(rig.storage.queue).toEqual([]);
    expect(rig.room.diagnostics.pendingIds()).toHaveLength(0);
  });

  test('a room reopens from the stored log and queue', async () => {
    const storage = new CountingClientStorage();
    storage.entries = [tallyEntry(1, 'bob', 5)];
    storage.queue = [{ id: 'q1', ts: 1, payload: AddOne({}) }];
    const rig = await openRoom(storage);
    expect(rig.room.diagnostics.sequence()).toBe(1);
    expect(tally(rig)).toBe(6);
    expect([...rig.room.diagnostics.pendingIds()]).toEqual(['q1']);
  });

  test('a stored log with a gap is wiped on open', async () => {
    const storage = new CountingClientStorage();
    storage.entries = [tallyEntry(5, 'bob', 1)];
    const rig = await openRoom(storage);
    expect(rig.room.diagnostics.sequence()).toBe(0);
    expect(storage.resets).toBe(1);
  });
});

describe('room client: re-syncs when its log cannot be trusted', () => {
  test('a welcome behind the local log wipes it and re-syncs from 0', async () => {
    const rig = await syncedWith([1, 2]);
    rig.transport.deliver(welcome([], 1));
    await rig.room.persistence.flush();
    expect(rig.room.diagnostics.sequence()).toBe(0);
    expect(lastSyncRequest(rig)).toEqual(syncFrom(0));
    expect(rig.storage.resets).toBe(1);
    expect(rig.storage.entries).toEqual([]);
  });

  test('a gap in the committed stream re-syncs from the local tip', async () => {
    const rig = await syncedWith([1]);
    rig.transport.deliver(committed([tallyEntry(3, 'bob', 3)]));
    expect(isSynced(rig)).toBe(false);
    expect(lastSyncRequest(rig)).toEqual(syncFrom(1));
  });
});

test('optimistic, confirmed, roster and live observations are independent', async () => {
  const rig = await syncedWith();
  const { room, transport } = rig;
  const displayed: number[] = [];
  const confirmed: number[] = [];
  const rosters: number[] = [];
  let signals = 0;
  room.state.watch(readTally, (value) => displayed.push(value), {
    immediate: true,
  });
  room.confirmed.watch(readTally, (value) => confirmed.push(value));
  room.roster.watch(
    (people) => people.length,
    (value) => rosters.push(value)
  );
  const off = room.live.on(AddOne, () => signals++);
  const signal = { v: WIRE_VERSION, kind: 'signal', payload: AddOne({}) };
  transport.deliver(signal);
  off();
  transport.deliver(signal);
  transport.deliver({ v: WIRE_VERSION, kind: 'roster', clients: [ACTOR] });
  change(rig, 1);
  expect(confirmed).toEqual([]);
  commitPredicted(rig, 1);
  transport.close();
  expect(displayed).toEqual([0, 1]);
  expect(confirmed).toEqual([1]);
  expect(rosters).toEqual([1]);
  expect(signals).toBe(1);
});
