import { expect, test } from 'bun:test';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { retryingConflicts } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { openDueWork, Ping } from './due-work-fixture';

function serializationFailure(): Error {
  return Object.assign(new Error('could not serialize access'), {
    code: '40001',
  });
}

function failingCommitOnce(db: SqlClient, armed: () => boolean): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (query) => db.query(query),
    run: (query) => db.run(query),
    prepare: (query) => db.prepare(query),
    transaction: (fn, mode) =>
      db.transaction(async (tx) => {
        const result = await fn(tx);
        if (armed()) throw serializationFailure();
        return result;
      }, mode),
  };
}

// regression: outbox-retried-commit-replays-post-commit-work
test('a delivery whose commit is retried in place runs its post-commit work once, for the attempt that committed', async () => {
  const h = await openDueWork();
  try {
    let attempt = 0;
    let failCommit = false;
    const observed: string[] = [];
    h.registerConsumer({
      id: 'ping-worker',
      on: Ping,
      handler: async () => {
        attempt += 1;
        failCommit = attempt === 1;
        const label = `attempt-${String(attempt)}`;
        return {
          notifyUserIds: [label],
          afterCommit: async () => {
            observed.push(label);
          },
        };
      },
    });
    await h.append({ id: 'first' });
    const db = retryingConflicts(
      failingCommitOnce(h.db, () => {
        const fail = failCommit;
        failCommit = false;
        return fail;
      }),
      { wait: async () => undefined, random: () => 0 }
    );
    const result = await drainOutbox({ ...h.deps, db });
    expect(attempt).toBe(2);
    expect(result.processed).toBe(1);
    expect(observed).toEqual(['attempt-2']);
    expect(result.notifyUserIds).toEqual(['attempt-2']);
  } finally {
    await h.db.disconnect();
  }
});
