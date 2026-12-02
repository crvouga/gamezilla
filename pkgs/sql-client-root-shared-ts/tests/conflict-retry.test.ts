import { describe, expect, test } from 'bun:test';
import {
  backoffWindowMs,
  CONFLICT_RETRY_ATTEMPTS,
  retryConflictingTransaction,
  retryingConflicts,
  withConflictRetry,
} from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

function serialization(): Error {
  return Object.assign(
    new Error('could not serialize access due to concurrent update'),
    { code: '40001' }
  );
}

function conflicting(failures: number) {
  let attempts = 0;
  return {
    work: async (): Promise<string> => {
      attempts += 1;
      if (attempts <= failures) throw serialization();
      return 'saved';
    },
    attempts: () => attempts,
  };
}

const noWait = { wait: async () => {}, random: () => 0 };

describe('withConflictRetry', () => {
  // regression: mutation-hot-topic-seq-conflict-500
  test('writers colliding on one hot row wait a random, growing share before rerunning', async () => {
    const waits: number[] = [];
    const run = conflicting(5);
    const value = await withConflictRetry(run.work, {
      wait: async (ms) => {
        waits.push(ms);
      },
      random: () => 0.999,
    });
    expect(value).toBe('saved');
    expect(run.attempts()).toBe(6);
    expect(waits).toEqual([24, 49, 99, 199, 399]);
  });

  test('the wait window doubles up to its cap', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(backoffWindowMs)).toEqual([
      25, 50, 100, 200, 400, 400, 400,
    ]);
  });

  test('a conflict that never clears still ends after its last attempt', async () => {
    const run = conflicting(Number.POSITIVE_INFINITY);
    await expect(withConflictRetry(run.work, noWait)).rejects.toMatchObject({
      code: '40001',
    });
    expect(run.attempts()).toBe(CONFLICT_RETRY_ATTEMPTS);
  });

  test('anything but a confirmed conflict is thrown at once', async () => {
    let attempts = 0;
    await expect(
      withConflictRetry(async () => {
        attempts += 1;
        throw new Error('connection lost');
      }, noWait)
    ).rejects.toThrow('connection lost');
    expect(attempts).toBe(1);
  });
});

describe('retryConflictingTransaction', () => {
  test('a client that already retries runs the transaction once, not attempts squared', async () => {
    const run = conflicting(Number.POSITIVE_INFINITY);
    const client = retryingConflicts(clientOver(), noWait);
    await expect(
      retryConflictingTransaction(client, run.work)
    ).rejects.toMatchObject({ code: '40001' });
    expect(run.attempts()).toBe(CONFLICT_RETRY_ATTEMPTS);
  });

  test('a plain client is retried here', async () => {
    const run = conflicting(2);
    expect(await retryConflictingTransaction(clientOver(), run.work)).toBe(
      'saved'
    );
    expect(run.attempts()).toBe(3);
  });
});

// A client whose every statement hits a serialization conflict; transactions
// run the body they are given against this same client.
function clientOver(onStatement: () => void = () => {}): SqlClient {
  const client: SqlClient = {
    connect: async () => {},
    disconnect: async () => {},
    query: async () => {
      onStatement();
      throw serialization();
    },
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    prepare: () => {
      throw new Error('unused');
    },
    transaction: (body) => body(client),
  };
  return client;
}

describe('retryingConflicts', () => {
  test('reruns a whole transaction, and leaves single statements alone', async () => {
    const run = conflicting(2);
    let statements = 0;
    const inner = clientOver(() => {
      statements += 1;
    });
    const client = retryingConflicts(inner, noWait);
    expect(await client.transaction(run.work)).toBe('saved');
    expect(run.attempts()).toBe(3);
    await expect(
      client.query(sql<{ x: number }>`SELECT 1 AS x`)
    ).rejects.toMatchObject({
      code: '40001',
    });
    expect(statements).toBe(1);
  });
});
