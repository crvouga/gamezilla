import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  createSqlWatch,
  WATCH_RETRY_FIRST_MS,
  WATCH_RETRY_MAX_MS,
} from '@pkgs/sync-engine-client-ts/sql-watch';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-sql-client';

type Row = { id: string; value: number };

async function peopleDb(people: readonly Row[]): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await db.run(
    sql`CREATE TABLE people (id TEXT PRIMARY KEY, value INTEGER NOT NULL)`
  );
  await replacePeople(db, people);
  return db;
}

async function replacePeople(
  db: Pick<SqlClient, 'run'>,
  people: readonly Row[]
): Promise<void> {
  await db.run(sql`DELETE FROM people`);
  for (const person of people) {
    await db.run(
      sql`INSERT INTO people (id, value) VALUES (${person.id}, ${person.value})`
    );
  }
}

// regression: sql-watch-unchanged-rows-repaint
test('a table change with the same Alice row keeps its snapshot and notification count', async () => {
  const bus = createTableChangeBus();
  const db = await peopleDb([{ id: 'alice', value: 7 }]);
  const watch = createSqlWatch({
    db,
    bus,
    query: sql<Row>`SELECT id, value FROM people`,
    timers: createHarnessClock().timers,
  });
  let notifications = 0;
  watch.subscribe(() => notifications++);
  try {
    await settle();
    const first = watch.getSnapshot();
    expect(first).toEqual([{ id: 'alice', value: 7 }]);
    expect(watch.getHydrated()).toBe(true);
    expect(notifications).toBe(1);
    bus.emit(['people']);
    await settle();
    expect(watch.getSnapshot()).toBe(first);
    expect(notifications).toBe(1);
    await replacePeople(db, [
      { id: 'alice', value: 8 },
      { id: 'bob', value: 9 },
    ]);
    bus.emit(['people']);
    await settle();
    expect(watch.getSnapshot()).toEqual([
      { id: 'alice', value: 8 },
      { id: 'bob', value: 9 },
    ]);
    expect(notifications).toBe(2);
    // regression: sql-watch-unchanged-neighbor-repaints
    const bob = watch.getSnapshot()[1];
    await replacePeople(db, [
      { id: 'alice', value: 10 },
      { id: 'bob', value: 9 },
    ]);
    bus.emit(['people']);
    await settle();
    expect(watch.getSnapshot()[1]).toBe(bob);
    expect(notifications).toBe(3);
    await replacePeople(db, [
      { id: 'bob', value: 9 },
      { id: 'alice', value: 10 },
    ]);
    bus.emit(['people']);
    await settle();
    expect(watch.getSnapshot()).toEqual([
      { id: 'bob', value: 9 },
      { id: 'alice', value: 10 },
    ]);
    expect(notifications).toBe(4);
  } finally {
    watch.close();
  }
});

test('an empty first read still hydrates once; irrelevant and identical changes stay quiet', async () => {
  const bus = createTableChangeBus();
  const watch = createSqlWatch({
    db: { query: async () => [] },
    bus,
    query: sql<Row>`SELECT id, value FROM people`,
    timers: createHarnessClock().timers,
  });
  let notifications = 0;
  watch.subscribe(() => notifications++);
  try {
    expect(watch.getHydrated()).toBe(false);
    await Promise.resolve();
    expect(watch.getHydrated()).toBe(true);
    expect(notifications).toBe(1);
    bus.emit(['other_table']);
    bus.emit(['people']);
    await Promise.resolve();
    expect(watch.getSnapshot()).toEqual([]);
    expect(notifications).toBe(1);
  } finally {
    watch.close();
  }
});

async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
}

async function failingDatabase(failures: number) {
  const real = await peopleDb([{ id: 'alice', value: 7 }]);
  let reads = 0;
  const db: Pick<SqlClient, 'query'> = {
    query: async (statement) => {
      reads += 1;
      if (reads <= failures) throw new Error('database is locked');
      return real.query(statement);
    },
  };
  return { db, reads: () => reads };
}

// regression: sql-watch-never-hydrates-after-failed-read
test('a first read that fails is retried until it answers, so the reader stops loading', async () => {
  const warn = console.warn;
  console.warn = () => undefined;
  const { clock, timers } = createHarnessClock();
  const { db, reads } = await failingDatabase(2);
  const watch = createSqlWatch({
    db,
    bus: createTableChangeBus(),
    query: sql<Row>`SELECT id, value FROM people`,
    timers,
  });
  try {
    await settle();
    expect(watch.getHydrated()).toBe(false);
    expect(reads()).toBe(1);
    clock.advance(WATCH_RETRY_FIRST_MS);
    await settle();
    expect(watch.getHydrated()).toBe(false);
    expect(reads()).toBe(2);
    clock.advance(WATCH_RETRY_FIRST_MS * 2);
    await settle();
    expect(watch.getHydrated()).toBe(true);
    expect(watch.getSnapshot()).toEqual([{ id: 'alice', value: 7 }]);
    expect(reads()).toBe(3);
    clock.advance(WATCH_RETRY_MAX_MS * 4);
    await settle();
    expect(reads()).toBe(3);
  } finally {
    watch.close();
    console.warn = warn;
  }
});

test('a closed watch stops retrying', async () => {
  const warn = console.warn;
  console.warn = () => undefined;
  const { clock, timers } = createHarnessClock();
  const { db, reads } = await failingDatabase(Number.POSITIVE_INFINITY);
  const watch = createSqlWatch({
    db,
    bus: createTableChangeBus(),
    query: sql<Row>`SELECT id, value FROM people`,
    timers,
  });
  try {
    await settle();
    expect(reads()).toBe(1);
    watch.close();
    clock.advance(WATCH_RETRY_MAX_MS * 4);
    await settle();
    expect(reads()).toBe(1);
  } finally {
    console.warn = warn;
  }
});

test('retries back off to a ceiling while the database keeps failing', async () => {
  const warn = console.warn;
  console.warn = () => undefined;
  const { clock, timers } = createHarnessClock();
  const { db, reads } = await failingDatabase(Number.POSITIVE_INFINITY);
  const watch = createSqlWatch({
    db,
    bus: createTableChangeBus(),
    query: sql<Row>`SELECT id, value FROM people`,
    timers,
  });
  try {
    await settle();
    let delay = WATCH_RETRY_FIRST_MS;
    for (let attempt = 1; attempt <= 8; attempt++) {
      expect(reads()).toBe(attempt);
      clock.advance(delay - 1);
      await settle();
      expect(reads()).toBe(attempt);
      clock.advance(1);
      await settle();
      delay = Math.min(delay * 2, WATCH_RETRY_MAX_MS);
    }
    expect(delay).toBe(WATCH_RETRY_MAX_MS);
  } finally {
    watch.close();
    console.warn = warn;
  }
});
