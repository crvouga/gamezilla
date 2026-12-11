import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  MutationUploadQueue,
  type MutationUploadRow,
} from '@pkgs/sync-engine-client-ts/mutation-upload-queue';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { applied, queueWith } from './mutation-upload-fixture';

test('a background page leaves the database alone, and uploads at once on return', async () => {
  const db = await queueWith([]);
  let reads = 0;
  const counted: typeof db = Object.assign(Object.create(db), {
    query: (query: Parameters<typeof db.query>[0]) => {
      reads += 1;
      return db.query(query);
    },
  });
  const { clock, timers } = createHarnessClock({ startMs: 10_000 });
  const { lifecycle, setForeground } = createControllableLifecycle();
  const queue = new MutationUploadQueue({
    db: counted,
    bus: createTableChangeBus(),
    clientId: () => 'client-1',
    postBatch: async (rows: readonly MutationUploadRow[]) => applied(rows),
    onError: () => undefined,
    lifecycle,
    timers,
    now: clock.now,
  });
  const settle = async () => {
    for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
  };
  const pass = async (ms: number) => {
    for (let waited = 0; waited < ms; waited += 100) {
      clock.advance(100);
      await settle();
    }
  };
  queue.start();
  await settle();
  setForeground(false);
  await pass(200);
  reads = 0;
  await pass(5_000);
  expect(reads).toBe(0);

  setForeground(true);
  await settle();
  expect(reads).toBe(1);
  await queue.stop();
});
