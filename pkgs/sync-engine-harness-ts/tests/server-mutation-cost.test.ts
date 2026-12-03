import { afterEach, expect, test } from 'bun:test';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { changePlan } from '@pkgs/sync-engine-harness-ts/operation-contracts';
import { operationImplementations } from '@pkgs/sync-engine-harness-ts/operation-implementations';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { createWorldTracker } from './operation-world-fixture';

const worlds = createWorldTracker();

afterEach(worlds.disposeAll);

class CountingClient implements SqlClient {
  constructor(
    private readonly inner: SqlClient,
    private readonly counter: { statements: number }
  ) {}

  connect(): Promise<void> {
    return this.inner.connect();
  }

  disconnect(): Promise<void> {
    return this.inner.disconnect();
  }

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
    this.counter.statements += 1;
    return this.inner.query(query);
  }

  run(query: Sql<unknown>): Promise<RunResult> {
    this.counter.statements += 1;
    return this.inner.run(query);
  }

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    return this.inner.prepare(query);
  }

  transaction<T>(body: (tx: SqlClient) => Promise<T>): Promise<T> {
    return this.inner.transaction((tx) =>
      body(new CountingClient(tx, this.counter))
    );
  }
}

function counting(db: SqlClient): {
  readonly db: SqlClient;
  readonly statements: () => number;
} {
  const counter = { statements: 0 };
  return {
    db: new CountingClient(db, counter),
    statements: () => counter.statements,
  };
}

test('the worker costs one statement pair when idle and a small constant per single-step operation', async () => {
  const ops = await worlds.open();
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
