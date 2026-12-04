import { expect, test } from 'bun:test';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { InMemoryClientStorage } from '@pkgs/room-adapter-memory-shared-ts/client-storage';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';
import { requestLocalState } from './reference-local-persistence';

function openableGate(): {
  readonly wait: Promise<void>;
  readonly open: () => void;
} {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open: () => open() };
}

class DelayedReadStorage extends InMemoryClientStorage {
  private readonly gate = openableGate();
  release(): void {
    this.gate.open();
  }
  override async loadLiveCheckpoint() {
    await this.gate.wait;
    return super.loadLiveCheckpoint();
  }
}

test('presentation waits for recovery before refreshing an existing local input epoch', async () => {
  // regression: local-simulation-refresh-before-recovery-ready
  const rig = await liveSessionRoom('players');
  const storage = new InMemoryClientStorage();
  const room = await rig.connect('alice', storage);
  present(
    rig.transports.get('alice'),
    "rig.transports.get('alice')"
  ).closeFromServer();
  let sequence = 0;
  const errors: unknown[] = [];
  const options = {
    owner: 'alice',
    rules: createTurnGames([continuousRaceGame.registration]),
    ...rig,
    createId: () => `local-${++sequence}`,
    onError: (error: unknown) => errors.push(error),
  };
  let local = new LocalSimulationSession({ ...options, room });
  const restoredStorage = new DelayedReadStorage();
  try {
    await local.flush();
    rig.clock.advance(100);
    await local.flush();
    await requestLocalState(local);
    const committed = await storage.loadCommitted();
    await restoredStorage.appendCommitted(committed.entries);
    await restoredStorage.saveQueued(await storage.loadQueued());
    await restoredStorage.replaceLiveCheckpoint(
      committed.lastSeq,
      present(
        await storage.loadLiveCheckpoint(),
        '(await storage.loadLiveCheckpoint())'
      ).payload
    );
    local.dispose();
    room.destroy();
    const restored = await rig.connect('alice', restoredStorage);
    expect(
      GameSessionsAttr.from(restored.getSnapshot()).current?.execution
    ).toBeDefined();
    local = new LocalSimulationSession({ ...options, room: restored });
    expect(local.isReady()).toBe(false);
    restoredStorage.release();
    await local.flush();
    expect(local.isReady()).toBe(true);
    expect((await requestLocalState(local)).tick).toBe(6);
    expect(errors).toEqual([]);
    expect(rig.errors).toEqual([]);
    local.dispose();
    expect(local.isReady()).toBe(false);
  } finally {
    restoredStorage.release();
    local.dispose();
    rig.dispose();
  }
});
