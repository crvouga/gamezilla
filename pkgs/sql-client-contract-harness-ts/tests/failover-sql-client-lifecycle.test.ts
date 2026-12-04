import { afterEach, describe, expect, test } from 'bun:test';
import { createFailoverSqlClient } from '@pkgs/sql-client-root-shared-ts/failover-sql-client';
import { STORAGE_FAULTS } from '@pkgs/sql-client-root-shared-ts/storage-faults';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  createSchema,
  faultyMockingbird,
  insert,
  opened,
  READ_ALL,
  world,
} from './failover-sql-client-world';
import { disconnectAll } from './harness-helpers';

afterEach(async () => {
  await disconnectAll(opened);
});

describe('connecting', () => {
  test('a database that will not open is replaced', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.cantOpen);
    await client.connect();
    expect(client.failedOver()).toBe(true);
  });

  test('connecting again after the failover is harmless', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.cantOpen);
    await client.connect();
    await client.connect();
    expect(await client.query(READ_ALL)).toEqual([]);
  });
});

describe('the last resort', () => {
  test('a replacement that cannot open is reported, then tried again', async () => {
    let attempts = 0;
    const { client, faulty } = await world({
      openFallback: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('no memory either');
        const fallback = SqlClientImplMockingbirdSqlite.open();
        await fallback.connect();
        opened.push(fallback);
        return fallback;
      },
    });
    faulty.breakWith(STORAGE_FAULTS.io);
    await expect(client.query(READ_ALL)).rejects.toThrow('no memory either');
    expect(client.failedOver()).toBe(false);
    expect(await client.query(READ_ALL)).toEqual([]);
    expect(client.failedOver()).toBe(true);
  });

  test('a replacement that cannot be readied is closed and not used', async () => {
    const { client, faulty } = await world({
      prepareFallback: async () => {
        throw new Error('schema failed');
      },
    });
    faulty.breakWith(STORAGE_FAULTS.io);
    await expect(client.query(READ_ALL)).rejects.toThrow('schema failed');
    expect(client.failedOver()).toBe(false);
  });

  test('a failing report of the failover does not undo it', async () => {
    const { client, faulty } = await world({
      onFailover: () => {
        throw new Error('reporter down');
      },
    });
    faulty.breakWith(STORAGE_FAULTS.io);
    expect(await client.query(READ_ALL)).toEqual([]);
    expect(client.failedOver()).toBe(true);
  });
});

describe('the rest of a browser database', () => {
  test('changes in other tabs are relayed until the failover', async () => {
    const { client, faulty } = await world();
    let heard = 0;
    const stop = client.onChanged?.(() => {
      heard += 1;
    });
    faulty.notifyChanged();
    expect(heard).toBe(1);
    faulty.breakWith(STORAGE_FAULTS.io);
    await client.query(READ_ALL);
    faulty.notifyChanged();
    expect(heard).toBe(1);
    stop?.();
  });

  test('a database without those parts shows none', async () => {
    const plain = SqlClientImplMockingbirdSqlite.open();
    await plain.connect();
    opened.push(plain);
    const client = createFailoverSqlClient({
      primary: plain,
      openFallback: () => Promise.resolve(plain),
    });
    expect(client.resetDatabase).toBeUndefined();
    expect(client.onChanged).toBeUndefined();
  });

  test('resetting a healthy database resets it', async () => {
    const { client, faulty } = await world();
    await client.resetDatabase?.();
    expect(faulty.resets()).toBe(1);
    expect(client.failedOver()).toBe(false);
  });

  test('resetting a database that cannot reset fails over instead', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.io);
    await client.resetDatabase?.();
    expect(client.failedOver()).toBe(true);
  });

  test('resetting the fresh database empties it', async () => {
    const { client, faulty } = await world();
    faulty.breakWith(STORAGE_FAULTS.io);
    await client.run(insert('k', 'v'));
    await client.resetDatabase?.();
    expect(await client.query(READ_ALL)).toEqual([]);
    await client.run(insert('k', 'again'));
    expect(await client.query(READ_ALL)).toEqual([{ k: 'k', v: 'again' }]);
  });

  test('disconnecting never throws', async () => {
    const { client } = await world({
      primary: {
        ...faultyMockingbird().client,
        disconnect: () => Promise.reject(new Error('already gone')),
      },
    });
    await client.disconnect();
  });
});

// regression: retired-identity-database-reopens
test('closing an identity during owner loss releases the pending replacement', async () => {
  const preparing = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const replacement = faultyMockingbird();
  const w = await world({
    openFallback: () => Promise.resolve(replacement.client),
    prepareFallback: async (db) => {
      await createSchema(db);
      preparing.resolve();
      await resume.promise;
    },
  });
  w.faulty.breakWith(() => new Error('Database owner disconnected'));
  const read = w.client.query(READ_ALL);
  await preparing.promise;
  await w.client.disconnect();
  resume.resolve();
  await expect(read).rejects.toThrow(/database is closed/i);
  expect(replacement.disconnects()).toBe(1);
  expect(w.failovers).toEqual([]);
  await expect(w.client.query(READ_ALL)).rejects.toThrow(/database is closed/i);
});

test('work after explicit disconnect never reopens the retired identity', async () => {
  const w = await world();
  await w.client.disconnect();
  const prepared = w.client.prepare(READ_ALL);
  await expect(prepared.query()).rejects.toThrow(/database is closed/i);
  expect(w.fallbacksOpened()).toBe(0);
});

test('an explicit reconnect binds statements to the new connection', async () => {
  const faulty = faultyMockingbird();
  const original = faulty.client;
  let session = 0;
  const w = await world({
    primary: {
      ...original,
      connect: async () => {
        session += 1;
        await original.connect();
      },
      disconnect: () => Promise.resolve(),
      prepare: (query) => {
        const boundSession = session;
        const statement = original.prepare(query);
        return {
          ...statement,
          query: (params) => {
            if (boundSession !== session)
              throw new Error('statement finalized');
            return statement.query(params);
          },
        };
      },
    },
  });
  const prepared = w.client.prepare(sql<{ ok: number }>`SELECT 1 AS ok`);
  try {
    expect(await prepared.query()).toEqual([{ ok: 1 }]);
    await w.client.disconnect();
    await w.client.connect();
    expect(await prepared.query()).toEqual([{ ok: 1 }]);
    expect(w.fallbacksOpened()).toBe(0);
  } finally {
    await original.disconnect();
  }
});

test('a reset after disconnect still reaches the durable database', async () => {
  const w = await world();
  await w.client.disconnect();
  await w.client.resetDatabase?.();
  expect(w.faulty.resets()).toBe(1);
  expect(w.fallbacksOpened()).toBe(0);
});

test('a new disconnect cancels a reconnect waiting for the previous close', async () => {
  const closing = Promise.withResolvers<void>();
  const w = await world({
    primary: {
      ...faultyMockingbird().client,
      disconnect: () => closing.promise,
    },
  });
  const firstClose = w.client.disconnect();
  const reopen = w.client.connect();
  const secondClose = w.client.disconnect();
  closing.resolve();
  await Promise.all([firstClose, secondClose]);
  await expect(reopen).rejects.toThrow(/database is closed/i);
  await expect(w.client.query(READ_ALL)).rejects.toThrow(/database is closed/i);
  expect(w.fallbacksOpened()).toBe(0);
});
