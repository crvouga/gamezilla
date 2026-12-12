import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { DurableObjectRoomStorage } from '@pkgs/room-adapter-durable-object-shared-ts/storage';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { TallyChanged } from '@pkgs/room-root-harness-ts/game-room';
import { ROOM_LIVE_STATE_MAX_BYTES } from '@pkgs/room-root-shared-ts/live-state';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import fc from 'fast-check';
import { MemoryKv } from './memory-kv';

const topic = 'room:recovery';

type StoreKind = 'memory' | 'durable';

function stores(kind: StoreKind) {
  const kv = new MemoryKv();
  const storage: RoomStorage =
    kind === 'memory'
      ? new InMemoryRoomStorage()
      : new DurableObjectRoomStorage(kv);
  return {
    storage,
    kv,
    reopen: () =>
      kind === 'memory' ? storage : new DurableObjectRoomStorage(kv),
  };
}

function isTallyPayload(value: unknown): value is { by: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'by' in value &&
    typeof value.by === 'number'
  );
}

async function replacesBounded(kind: StoreKind): Promise<void> {
  await assertProperty(
    `room live state bounded replacement ${kind}`,
    fc.asyncProperty(
      fc.array(fc.integer({ min: 0, max: 1000 }), {
        minLength: 1,
        maxLength: 100,
      }),
      async (frames) => {
        const { storage, kv } = stores(kind);
        for (const tick of frames)
          expect(
            await storage.replaceLiveState(topic, 0, TallyChanged({ by: tick }))
          ).toBe(true);
        expect((await storage.loadLiveState(topic))?.payload).toEqual(
          TallyChanged({ by: present(frames.at(-1), 'frames.at(-1)') })
        );
        expect(await storage.loadEventsAfter(topic, 0)).toEqual([]);
        expect(await storage.getLastSeq(topic)).toBe(0);
        if (kind === 'durable') expect(kv.values.size).toBe(2);
      }
    )
  );
}

async function staleWriterCannotReplace(kind: StoreKind): Promise<void> {
  const { storage, reopen } = stores(kind);
  await storage.getLastSeq(topic);
  await storage.replaceLiveState(topic, 0, TallyChanged({ by: 3 }));
  const writer = reopen();
  await writer.commitCommand(topic, 'next', [
    { seq: 1, event: TallyChanged({ by: 1 }) },
  ]);
  await writer.replaceLiveState(topic, 1, TallyChanged({ by: 6 }));
  expect(
    await storage.replaceLiveState(topic, 0, TallyChanged({ by: 4 }))
  ).toBe(false);
  expect((await reopen().loadLiveState(topic))?.payload).toEqual(
    TallyChanged({ by: 6 })
  );
}

async function overLimitPreservesLast(kind: StoreKind): Promise<void> {
  const { storage } = stores(kind);
  await storage.replaceLiveState(topic, 0, TallyChanged({ by: 3 }));
  const huge = {
    type: TallyChanged.type,
    payload: '🌕'.repeat(ROOM_LIVE_STATE_MAX_BYTES / 4),
  };
  await expect(storage.replaceLiveState(topic, 0, huge)).rejects.toThrow(
    'byte limit'
  );
  expect((await storage.loadLiveState(topic))?.payload).toEqual(
    TallyChanged({ by: 3 })
  );
}

async function erasureRewritesRecovery(kind: StoreKind): Promise<void> {
  const { storage } = stores(kind);
  await storage.replaceLiveState(topic, 0, {
    type: TallyChanged.type,
    payload: { owner: 'alice' },
  });
  await storage.eraseIdentity(
    topic,
    { identity: 'alice', replacement: 'deleted:person' },
    {
      commandId: 'erasure',
      entry: { seq: 1, event: TallyChanged({ by: 0 }) },
    }
  );
  expect((await storage.loadLiveState(topic))?.payload.payload).toEqual({
    owner: 'deleted:person',
  });
  expect(await storage.getLastSeq(topic)).toBe(1);
  expect(await storage.getDedupOutcome(topic, 'erasure')).not.toBeNull();
}

async function snapshotReadsCannotMutate(kind: StoreKind): Promise<void> {
  const { storage } = stores(kind);
  const frame = { type: TallyChanged.type, payload: { by: 6 } };
  await storage.replaceLiveState(topic, 0, frame);
  frame.payload.by = 0;
  const read = await storage.loadLiveState(topic);
  const recovered = present(read, 'read').payload.payload;
  if (!isTallyPayload(recovered))
    throw new Error('recovered payload is not a tally');
  recovered.by = 1;
  expect((await storage.loadLiveState(topic))?.payload).toEqual(
    TallyChanged({ by: 6 })
  );
  expect(await storage.replaceLiveState(topic, 0, null)).toBe(true);
  expect(await storage.loadLiveState(topic)).toBeNull();
}

for (const kind of ['memory', 'durable'] as const)
  describe(kind, () => {
    test('older and repeated revisions cannot overwrite a newer recovery frame at the same tip', async () => {
      const { storage, reopen } = stores(kind);
      const newer = TallyChanged({ by: 2 });
      const older = TallyChanged({ by: 1 });
      expect(await storage.replaceLiveState(topic, 0, newer, 2)).toBe(true);
      expect(await reopen().replaceLiveState(topic, 0, older, 1)).toBe(false);
      expect(await storage.replaceLiveState(topic, 0, older, 2)).toBe(false);
      expect(await reopen().loadLiveState(topic)).toEqual({
        atSeq: 0,
        revision: 2,
        payload: newer,
      });
      await storage.commitCommand(topic, 'next', [
        { seq: 1, event: newer, ts: 1, actor: { id: 'alice', clientId: 'a' } },
      ]);
      expect(await storage.replaceLiveState(topic, 1, older, 1)).toBe(true);
    });

    test('live frames replace one value without growing the event or retry journal', () =>
      replacesBounded(kind));

    test('a stale writer cannot replace live state after the durable log advances', () =>
      staleWriterCannotReplace(kind));

    test('over-limit UTF-8 frames preserve the last valid live state', () =>
      overLimitPreservesLast(kind));

    test('erasure rewrites recovery bytes together with the log and retry outcomes', () =>
      erasureRewritesRecovery(kind));

    test('snapshot reads cannot mutate saved recovery bytes', () =>
      snapshotReadsCannotMutate(kind));
  });

test('an interrupted Durable Object replacement retains its previous frame', async () => {
  const { storage, kv, reopen } = stores('durable');
  await storage.replaceLiveState(topic, 0, TallyChanged({ by: 3 }));
  kv.failPutNumber = kv.puts + 1;
  await expect(
    storage.replaceLiveState(topic, 0, TallyChanged({ by: 6 }))
  ).rejects.toThrow('interrupted write');
  expect((await reopen().loadLiveState(topic))?.payload).toEqual(
    TallyChanged({ by: 3 })
  );
});
