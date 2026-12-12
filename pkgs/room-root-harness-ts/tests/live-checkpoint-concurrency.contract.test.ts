import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Message } from '@pkgs/message-shared-ts/message';
import {
  AddOne,
  gameRoomModule,
  readTally,
  TallyChanged,
} from '@pkgs/room-root-harness-ts/game-room';
import type { LiveRoomPorts } from '@pkgs/room-root-shared-ts/runtime';
import { WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { CountingRoomStorage } from './counting-room-storage';
import { addOneCommand, connectPerson, startServer } from './server-rig';

class HeldCheckpointStorage extends CountingRoomStorage {
  readonly held: (() => void)[] = [];
  hold = false;
  liveWrites = 0;

  override async replaceLiveCheckpoint(
    ...args: Parameters<CountingRoomStorage['replaceLiveCheckpoint']>
  ): Promise<boolean> {
    this.liveWrites += 1;
    if (this.hold) await new Promise<void>((r) => this.held.push(r));
    return super.replaceLiveCheckpoint(...args);
  }

  release(): void {
    this.hold = false;
    for (const resume of this.held.splice(0)) resume();
  }
}

async function liveRig() {
  const storage = new HeldCheckpointStorage();
  const received: string[] = [];
  const live: { ports: LiveRoomPorts<Message> | null } = { ports: null };
  const rig = await startServer({
    storage,
    module: {
      ...gameRoomModule,
      live: {
        start: (ports) => {
          live.ports = ports;
          return {
            recoverCommand: (_state, payload) =>
              TallyChanged.is(payload) ? AddOne({}) : null,
            stateChanged() {},
            dispose() {},
            receiveSignal: (command) => {
              received.push(command.id);
              return null;
            },
          };
        },
      },
    },
  });
  const ports = present(live.ports, 'live runtime ports');
  return { rig, storage, received, ports };
}

test('a slow live checkpoint write delays neither signals nor commands', async () => {
  const { rig, storage, received, ports } = await liveRig();
  connectPerson(rig, 'alice');
  storage.hold = true;
  const saved = ports.saveLiveState(TallyChanged({ by: 1 }));
  await rig.server.handleClientMessage('alice', 'alice', {
    v: WIRE_VERSION,
    kind: 'signal',
    id: 'control-1',
    ts: 0,
    payload: AddOne({}),
  });
  expect(received).toEqual(['control-1']);
  await rig.server.handleClientMessage('alice', 'alice', addOneCommand('c1'));
  expect(readTally(rig.server.getCommittedState())).toBe(1);
  storage.release();
  expect(await saved).toBe(false);
});

test('checkpoint writes run one at a time and a write behind a commit is refused', async () => {
  const { rig, storage, ports } = await liveRig();
  connectPerson(rig, 'alice');
  storage.hold = true;
  const first = ports.saveLiveState(TallyChanged({ by: 1 }));
  const second = ports.saveLiveState(TallyChanged({ by: 2 }));
  await Promise.resolve();
  expect(storage.held).toHaveLength(1);
  storage.release();
  expect(await first).toBe(true);
  expect(await second).toBe(true);
  expect((await storage.loadLiveCheckpoint())?.payload).toEqual(
    TallyChanged({ by: 2 })
  );
  storage.hold = true;
  const stale = ports.saveLiveState(TallyChanged({ by: 3 }));
  const behind = ports.saveLiveState(TallyChanged({ by: 4 }));
  await rig.server.handleClientMessage('alice', 'alice', addOneCommand('c1'));
  storage.release();
  expect(await stale).toBe(false);
  expect(await behind).toBe(false);
  expect((await storage.loadLiveCheckpoint())?.payload).toEqual(
    TallyChanged({ by: 2 })
  );
});

test('a checkpoint the runtime cannot recover from is refused without a write', async () => {
  const { storage, ports } = await liveRig();
  const writes = storage.liveWrites;
  expect(await ports.saveLiveState(AddOne({}))).toBe(false);
  expect(storage.liveWrites).toBe(writes);
});
