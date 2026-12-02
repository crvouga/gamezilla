import { describe, expect, test } from 'bun:test';
import { DurableObjectRoomStorage } from '@pkgs/room-adapter-durable-object-shared-ts/storage';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import {
  applicableCases,
  STORAGE_CONFORMANCE_CASES,
  type StorageCapabilities,
  type StorageFactory,
} from '@pkgs/room-formal-harness-ts/storage-conformance';
import { TransactionalKv } from '@pkgs/room-formal-harness-ts/transactional-kv';

const ADAPTERS: readonly {
  readonly name: string;
  readonly capabilities: StorageCapabilities;
  readonly make: StorageFactory;
}[] = [
  {
    name: 'in-memory adapter',
    capabilities: {
      multiTopic: true,
      durable: false,
      injectsStorageFaults: false,
    },
    make: () => {
      const storage = new InMemoryRoomStorage();
      return {
        storage,
        reopen: () => storage,
        failNextCommit: () => {
          throw new Error('the in-memory adapter has no fault hook');
        },
      };
    },
  },
  {
    name: 'durable object adapter',
    capabilities: {
      multiTopic: false,
      durable: true,
      injectsStorageFaults: true,
    },
    make: () => {
      const kv = new TransactionalKv();
      return {
        storage: new DurableObjectRoomStorage(kv),
        reopen: () => new DurableObjectRoomStorage(kv),
        failNextCommit: (kind) =>
          kv.armFault({
            kind:
              kind === 'before' ? 'fail-before-commit' : 'fail-after-commit',
          }),
      };
    },
  },
];

for (const adapter of ADAPTERS) {
  describe(`storage contract: ${adapter.name}`, () => {
    for (const item of applicableCases(adapter.capabilities)) {
      test(`${item.id}: ${item.guarantee}`, async () => {
        // regression: room-storage-commits-over-refusal
        await item.run(adapter.make);
      });
    }
  });
}

test('every contract case is exercised by at least one adapter', () => {
  const exercised = new Set(
    ADAPTERS.flatMap((adapter) =>
      applicableCases(adapter.capabilities).map((item) => item.id)
    )
  );
  expect([...exercised].sort()).toEqual(
    STORAGE_CONFORMANCE_CASES.map((item) => item.id).sort()
  );
});
