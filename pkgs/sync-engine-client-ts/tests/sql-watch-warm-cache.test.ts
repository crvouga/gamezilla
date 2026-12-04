import { describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createSqlWatchRegistry } from '@pkgs/sync-engine-client-ts/shared-watch-registry';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import { fakeSqlClient } from './fake-sql-client';

function flushMicrotasks(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve());
}

describe('createSqlWatchRegistry warm snapshot cache', () => {
  test('reopening a watch whose dependency tables did not change hydrates synchronously with zero DB queries', async () => {
    const { timers } = createHarnessClock();
    const bus = createTableChangeBus();
    let reads = 0;
    let rows: Record<string, unknown>[] = [{ id: 'a' }];
    const db = fakeSqlClient({
      query: async () => {
        reads += 1;
        return rows;
      },
      run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    });
    const registry = createSqlWatchRegistry({
      db,
      bus,
      timers,
      scheduleNotify: undefined,
    });
    const query = sql<{ id: string }>`SELECT id FROM profiles`;

    const first = registry.watch(query);
    const stopFirst = first.subscribe(() => undefined);
    await flushMicrotasks();
    expect(reads).toBe(1);
    expect(first.getHydrated()).toBe(true);
    expect(first.getSnapshot()).toEqual([{ id: 'a' }]);
    stopFirst();

    const second = registry.watch(query);
    const stopSecond = second.subscribe(() => undefined);
    expect(second.getHydrated()).toBe(true);
    expect(second.getSnapshot()).toEqual([{ id: 'a' }]);
    await flushMicrotasks();
    expect(reads).toBe(1);
    stopSecond();

    rows = [{ id: 'b' }];
    bus.emit(['profiles']);
    const third = registry.watch(query);
    const stopThird = third.subscribe(() => undefined);
    expect(third.getHydrated()).toBe(false);
    await flushMicrotasks();
    expect(reads).toBe(2);
    expect(third.getHydrated()).toBe(true);
    expect(third.getSnapshot()).toEqual([{ id: 'b' }]);
    stopThird();

    registry.clearWarm();
    const fourth = registry.watch(query);
    const stopFourth = fourth.subscribe(() => undefined);
    expect(fourth.getHydrated()).toBe(false);
    await flushMicrotasks();
    expect(reads).toBe(3);
    stopFourth();
  });
});
