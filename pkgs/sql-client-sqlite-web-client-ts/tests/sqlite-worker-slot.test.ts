import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createSqliteWorkerSlot } from '@pkgs/sql-client-sqlite-web-client-ts/sqlite-worker-slot';
import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';

type FakeWorker = SqliteWorkerHandle & {
  readonly name: string;
  terminated: boolean;
};

function fakeStarts() {
  const started: FakeWorker[] = [];
  const start = (name: string): FakeWorker => {
    const worker: FakeWorker = {
      name,
      terminated: false,
      onmessage: null,
      onerror: null,
      postMessage: () => undefined,
      terminate: () => {
        worker.terminated = true;
      },
    };
    started.push(worker);
    return worker;
  };
  return { started, start };
}

function startedAt(started: readonly FakeWorker[], index: number): FakeWorker {
  return present(started[index], `started worker ${index}`);
}

function fail(worker: FakeWorker): void {
  worker.onerror?.(new ErrorEvent('error', { message: 'Unexpected token <' }));
}

describe('sqlite worker slot warming', () => {
  test('the first open adopts the warm worker instead of starting another', () => {
    const { started, start } = fakeStarts();
    const slot = createSqliteWorkerSlot(start);
    slot.warm();
    const adopted = slot.spawn('user_1');
    expect(started).toHaveLength(1);
    expect(adopted).toBe(startedAt(started, 0));
    expect(adopted.onerror).toBeNull();
    expect(startedAt(started, 0).terminated).toBe(false);
  });

  test('later opens start their own worker, and the page warms only once', () => {
    const { started, start } = fakeStarts();
    const slot = createSqliteWorkerSlot(start);
    slot.warm();
    slot.spawn('user_1');
    slot.warm();
    const second = slot.spawn('user_1');
    expect(started).toHaveLength(2);
    expect(second).toBe(startedAt(started, 1));
    expect(startedAt(started, 1).name).toBe('sqlite:user_1');
  });

  test('a warm worker whose script failed is replaced, so the open sees its own error', () => {
    const { started, start } = fakeStarts();
    const slot = createSqliteWorkerSlot(start);
    slot.warm();
    fail(startedAt(started, 0));
    const opened = slot.spawn('user_1');
    expect(started).toHaveLength(2);
    expect(startedAt(started, 0).terminated).toBe(true);
    expect(opened).toBe(startedAt(started, 1));
  });
});

describe('sqlite worker slot release', () => {
  test('discard frees an unclaimed warm worker and leaves a claimed one alone', () => {
    const unclaimed = fakeStarts();
    const idle = createSqliteWorkerSlot(unclaimed.start);
    idle.warm();
    idle.discard();
    expect(startedAt(unclaimed.started, 0).terminated).toBe(true);

    const claimed = fakeStarts();
    const used = createSqliteWorkerSlot(claimed.start);
    used.warm();
    used.spawn('user_1');
    used.discard();
    expect(startedAt(claimed.started, 0).terminated).toBe(false);
  });

  test('without warming, opens start a worker as before', () => {
    const { started, start } = fakeStarts();
    const slot = createSqliteWorkerSlot(start);
    slot.discard();
    const opened = slot.spawn('user_1');
    expect(started).toHaveLength(1);
    expect(opened).toBe(startedAt(started, 0));
    expect(startedAt(started, 0).name).toBe('sqlite:user_1');
  });

  test('a worker that cannot start leaves the open to report it', () => {
    let calls = 0;
    const slot = createSqliteWorkerSlot(() => {
      calls += 1;
      throw new Error('Workers are blocked');
    });
    expect(() => slot.warm()).not.toThrow();
    expect(() => slot.spawn('user_1')).toThrow('Workers are blocked');
    expect(calls).toBe(2);
  });
});
