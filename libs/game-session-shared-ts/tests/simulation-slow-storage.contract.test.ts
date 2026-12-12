import { expect, test } from 'bun:test';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';
import { requestState } from './reference-simulation-room';

class HeldLiveStorage extends InMemoryRoomStorage {
  readonly held: (() => void)[] = [];
  hold = false;
  failWrite = -1;
  writes = 0;

  override async replaceLiveState(
    ...args: Parameters<InMemoryRoomStorage['replaceLiveState']>
  ): Promise<boolean> {
    const write = ++this.writes;
    if (this.hold) await new Promise<void>((r) => this.held.push(r));
    if (write === this.failWrite) throw new Error('delayed failure');
    return super.replaceLiveState(...args);
  }

  release(): void {
    this.hold = false;
    for (const resume of this.held.splice(0)) resume();
  }
}

test.each([
  { matched: false, ticks: 9 },
  { matched: true, ticks: 9 },
  { matched: false, ticks: 30 },
  { matched: true, ticks: 30 },
])(
  'reversed recovery writes publish in order and coalesce pending frames %j',
  async ({ matched, ticks: elapsed }) => {
    const storage = new HeldLiveStorage();
    const rig = await liveSessionRoom(false, continuousRaceGame, matched, {
      storage,
      at: 0,
    });
    try {
      const alice = await rig.connect('alice');
      const bob = await rig.connect('bob');
      await rig.advance(6);
      await requestState(alice);
      const seen = new Map<string, number[]>();
      const releases = Object.entries({ alice, bob }).map(([name, room]) =>
        room.live.watch((message) => {
          if (!SimulationStateChanged.is(message)) return;
          seen.set(name, [...(seen.get(name) ?? []), message.payload.tick]);
        })
      );
      storage.hold = true;
      const before = storage.writes;
      await rig.advance(elapsed);
      expect(storage.held).toHaveLength(2);
      expect(seen.size).toBe(0);
      // Complete the second write first. The older write must never rewind either peer.
      storage.held.reverse();
      storage.release();
      await rig.settle();
      await rig.settle();
      for (const release of releases) release();
      for (const name of ['alice', 'bob']) {
        const ticks = seen.get(name) ?? [];
        // The longer window crosses a durable checkpoint, invalidating both old writes.
        expect(ticks).toEqual(elapsed === 9 ? [12, 15] : [36]);
      }
      expect(storage.writes - before).toBe(3);
      expect(rig.errors).toEqual([]);
    } finally {
      rig.dispose();
    }
  }
);

test('a late failed write cannot stop a game after a newer frame was saved', async () => {
  const storage = new HeldLiveStorage();
  const rig = await liveSessionRoom(false, continuousRaceGame, false, {
    storage,
    at: 0,
  });
  try {
    const alice = await rig.connect('alice');
    await rig.connect('bob');
    await rig.advance(6);
    await requestState(alice);
    storage.hold = true;
    storage.failWrite = storage.writes + 1;
    await rig.advance(6);
    expect(storage.held).toHaveLength(2);
    storage.held.pop()?.();
    await rig.settle();
    storage.release();
    await rig.settle();
    await rig.advance(3);
    expect((await requestState(alice)).tick).toBe(15);
    expect(rig.errors).toEqual([]);
  } finally {
    storage.release();
    rig.dispose();
  }
});
