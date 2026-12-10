import { expect, test } from 'bun:test';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';
import { requestState } from './reference-simulation-room';

class HeldLiveStorage extends InMemoryRoomStorage {
  readonly held: (() => void)[] = [];
  hold = false;
  writes = 0;

  override async replaceLiveCheckpoint(
    ...args: Parameters<InMemoryRoomStorage['replaceLiveCheckpoint']>
  ): Promise<boolean> {
    this.writes += 1;
    if (this.hold) await new Promise<void>((r) => this.held.push(r));
    return super.replaceLiveCheckpoint(...args);
  }

  release(): void {
    this.hold = false;
    for (const resume of this.held.splice(0)) resume();
  }
}

test.each([false, true])(
  'a slow recovery write publishes the newest court once it lands instead of a backlog (matched=%s)',
  async (matched) => {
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
        room.subscribeSignal((message) => {
          if (!SimulationStateChanged.is(message)) return;
          seen.set(name, [...(seen.get(name) ?? []), message.payload.tick]);
        })
      );
      storage.hold = true;
      const before = storage.writes;
      await rig.advance(30);
      expect(storage.writes - before).toBe(1);
      expect(seen.size).toBe(0);
      storage.release();
      await rig.settle();
      await rig.settle();
      for (const release of releases) release();
      for (const name of ['alice', 'bob']) {
        const ticks = seen.get(name) ?? [];
        expect(ticks.length).toBeLessThanOrEqual(2);
        expect(ticks.at(-1)).toBe(36);
      }
      expect(storage.writes - before).toBe(2);
      expect(rig.errors).toEqual([]);
    } finally {
      rig.dispose();
    }
  }
);
