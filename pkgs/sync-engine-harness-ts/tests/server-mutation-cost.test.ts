import { afterEach, expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { changePlan } from '@pkgs/sync-engine-harness-ts/operation-contracts';
import { operationImplementations } from '@pkgs/sync-engine-harness-ts/operation-implementations';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { openOperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';

let ops: OperationWorld | undefined;

afterEach(async () => {
  await ops?.dispose();
  ops = undefined;
});

function counting(db: SqlClient): {
  readonly db: SqlClient;
  readonly statements: () => number;
} {
  let count = 0;
  const wrap = (inner: SqlClient): SqlClient => ({
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: (query) => {
      count += 1;
      return inner.query(query);
    },
    run: (query) => {
      count += 1;
      return inner.run(query);
    },
    prepare: (query) => inner.prepare(query),
    transaction: (body) => inner.transaction((tx) => body(wrap(tx))),
  });
  return { db: wrap(db), statements: () => count };
}

test('the worker costs one statement pair when idle and a small constant per single-step operation', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const implementations = operationImplementations(ops.provider, ops.policy);
  const meter = counting(ops.world.server.db);
  const worker = createOperationWorker({
    db: meter.db,
    mutations: mutationRegistry([changePlan]),
    executors: implementations.executors,
    now: ops.world.time.clock.now,
    createId: () => 'worker-token',
    timers: ops.world.time.timers,
    workerId: 'meter',
  });
  await worker.runDue();
  expect(meter.statements()).toBeLessThanOrEqual(2);
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  const before = meter.statements();
  await worker.runDue();
  expect(meter.statements() - before).toBeLessThanOrEqual(12);
  expect(ops.provider.effectCount('changePlan')).toBe(1);
});
