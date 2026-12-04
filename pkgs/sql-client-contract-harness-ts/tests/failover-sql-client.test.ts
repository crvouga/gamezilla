import { afterEach, describe, expect, test } from 'bun:test';
import {
  STATEMENT_ERRORS,
  STORAGE_FAULTS,
} from '@pkgs/sql-client-root-shared-ts/storage-faults';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  insert,
  manualTimers,
  opened,
  READ_ALL,
  type Row,
  world,
} from './failover-sql-client-world';
import { disconnectAll, storageFaultNames } from './harness-helpers';

afterEach(async () => {
  await disconnectAll(opened);
});

describe('a healthy database', () => {
  test('answers as itself and never fails over', async () => {
    const { client, faulty, failovers } = await world();
    expect(await client.query(READ_ALL)).toEqual([{ k: 'a', v: 'stored' }]);
    expect(await client.run(insert('b', 'two'))).toMatchObject({ changes: 1 });
    expect(
      await client.transaction(async (tx) => {
        await tx.run(insert('c', 'three'));
        return tx.query(READ_ALL);
      })
    ).toHaveLength(3);
    const prepared = client.prepare(sql<Row>`SELECT k, v FROM kv WHERE k = ?`);
    expect(await prepared.query(['b'])).toEqual([{ k: 'b', v: 'two' }]);
    expect(client.failedOver()).toBe(false);
    expect(failovers).toEqual([]);
    expect(faulty.disconnects()).toBe(0);
  });
});

describe('storage that fails', () => {
  registerFaultReadTests();
  registerFaultRecoveryTests();
});

function registerFaultReadTests(): void {
  test.each(storageFaultNames())(
    'a read after %s is answered by a fresh database',
    async (name) => {
      const { client, faulty, failovers, fallbacksOpened } = await world();
      faulty.breakWith(STORAGE_FAULTS[name]);
      expect(await client.query(READ_ALL)).toEqual([]);
      expect(client.failedOver()).toBe(true);
      expect(fallbacksOpened()).toBe(1);
      expect(failovers).toHaveLength(1);
      expect(faulty.disconnects()).toBe(1);
      await client.run(insert('x', 'after'));
      expect(await client.query(READ_ALL)).toEqual([{ k: 'x', v: 'after' }]);
    }
  );

  test('a write that met the failure lands on the fresh database', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.io);
    await client.run(insert('b', 'kept'));
    expect(await client.query(READ_ALL)).toEqual([{ k: 'b', v: 'kept' }]);
  });

  test('a failure once is enough, even when the primary heals', async () => {
    const { client, faulty, fallbacksOpened } = await world();
    faulty.failNextCallWith(STORAGE_FAULTS.corrupt());
    const before = faulty.calls();
    await client.query(READ_ALL);
    expect(client.failedOver()).toBe(true);
    await client.query(READ_ALL);
    await client.query(READ_ALL);
    expect(fallbacksOpened()).toBe(1);
    expect(faulty.calls() - before).toBe(1);
  });

  test('a wording nobody knows fails over when the probe also fails', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.unrecognised);
    expect(await client.query(READ_ALL)).toEqual([]);
    expect(client.failedOver()).toBe(true);
  });

  test('a wording nobody knows is reported when the database still answers', async () => {
    const { client, faulty, failovers } = await world();
    const odd = new Error('something unforeseen about this one statement');
    faulty.failNextCallWith(odd);
    await expect(client.query(READ_ALL)).rejects.toBe(odd);
    expect(client.failedOver()).toBe(false);
    expect(failovers).toEqual([]);
    expect(await client.query(READ_ALL)).toEqual([{ k: 'a', v: 'stored' }]);
  });
}

function registerFaultRecoveryTests(): void {
  test('many calls at once open exactly one replacement', async () => {
    const { client, faulty, fallbacksOpened, failovers } = await world();
    faulty.breakWith(STORAGE_FAULTS.corrupt);
    const answers = await Promise.all(
      Array.from({ length: 25 }, () => client.query(READ_ALL))
    );
    expect(answers.every((rows) => rows.length === 0)).toBe(true);
    expect(fallbacksOpened()).toBe(1);
    expect(failovers).toHaveLength(1);
  });

  test('prepared statements move to the fresh database', async () => {
    const { client, faulty } = await world();
    const byKey = client.prepare(sql<Row>`SELECT k, v FROM kv WHERE k = ?`);
    expect(await byKey.query(['a'])).toEqual([{ k: 'a', v: 'stored' }]);
    faulty.breakWith(STORAGE_FAULTS.io);
    expect(await byKey.query(['a'])).toEqual([]);
    await client.run(insert('a', 'again'));
    expect(await byKey.query(['a'])).toEqual([{ k: 'a', v: 'again' }]);
    const writer = client.prepare(
      sql<Row>`INSERT INTO kv (k, v) VALUES (?, ?)`
    );
    expect(await writer.run(['z', 'last'])).toMatchObject({ changes: 1 });
  });

  test('a failure in the fresh database is reported, not hidden', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.io);
    await client.query(READ_ALL);
    await expect(
      client.run(sql`INSERT INTO nowhere (x) VALUES (1)`)
    ).rejects.toThrow(/no such table/);
    expect(client.failedOver()).toBe(true);
  });
}

describe('what the database answers is reported as it would be', () => {
  test.each(Object.entries(STATEMENT_ERRORS))(
    '%s is thrown and the storage is kept',
    async (name, message) => {
      const { client, faulty, failovers } = await world();
      const error = new Error(message);
      faulty.failNextCallWith(error);
      await expect(client.run(insert('b', 'two'))).rejects.toBe(error);
      expect(client.failedOver(), name).toBe(false);
      expect(failovers).toEqual([]);
      expect(await client.query(READ_ALL)).toEqual([{ k: 'a', v: 'stored' }]);
    }
  );

  test('a real constraint violation keeps the stored data', async () => {
    const { client, failovers } = await world();
    await expect(client.run(insert('a', 'dup'))).rejects.toThrow(
      /UNIQUE|constraint/i
    );
    await expect(client.query(sql<Row>`SELECT * FROM missing`)).rejects.toThrow(
      /no such table/
    );
    expect(client.failedOver()).toBe(false);
    expect(failovers).toEqual([]);
    expect(await client.query(READ_ALL)).toEqual([{ k: 'a', v: 'stored' }]);
  });
});

describe('a database that hangs', () => {
  test('a call outlasting the deadline is a failure', async () => {
    const timers = manualTimers();
    const { client, faulty } = await world({
      deadline: { timers, ms: 5000 },
    });
    faulty.hang();
    const answer = client.query(READ_ALL);
    timers.advance(5000);
    expect(await answer).toEqual([]);
    expect(client.failedOver()).toBe(true);
  });

  test('a call that answers in time leaves no timer behind', async () => {
    const timers = manualTimers();
    const { client } = await world({ deadline: { timers, ms: 5000 } });
    await client.query(READ_ALL);
    await client.run(insert('b', 'two'));
    expect(timers.pending()).toBe(0);
    expect(client.failedOver()).toBe(false);
  });

  test('a hung connect fails over', async () => {
    const timers = manualTimers();
    const { client, faulty } = await world({ deadline: { timers, ms: 8000 } });
    faulty.hang();
    const connected = client.connect();
    timers.advance(8000);
    await connected;
    expect(client.failedOver()).toBe(true);
    expect(await client.query(READ_ALL)).toEqual([]);
  });
});
