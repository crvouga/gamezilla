import { describe, expect, test } from 'bun:test';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createOwnerRuntime } from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import { createMemorySqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/memory-sql-owner';
import type {
  RpcOp,
  RpcRequest,
  RpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

const parkedTimers: Timers = {
  setTimeout: () => 0,
  clearTimeout: () => undefined,
  setInterval: () => 0,
  clearInterval: () => undefined,
};

function recording(client: SqlClient, log: string[]): SqlClient {
  return {
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    query: <T extends Record<string, unknown>>(query: Sql<T>) => {
      log.push(query.sql);
      return client.query(query);
    },
    run: (query) => {
      log.push(query.sql);
      return client.run(query);
    },
    prepare: (query) => client.prepare(query),
    transaction: (fn) => client.transaction(fn),
  };
}

function recordingOwner(log: string[]): SqlOwner {
  const logger = createNoopLogger();
  const owner = createMemorySqlOwner({ dbName: 'queue', logger });
  return { ...owner, open: async () => recording(await owner.open(), log) };
}

async function openRuntime() {
  const log: string[] = [];
  const runtime = createOwnerRuntime({
    dbName: 'queue',
    timers: parkedTimers,
    logger: createNoopLogger(),
    createOwner: () => recordingOwner(log),
  });
  await runtime.open();
  let nextId = 0;
  const send = async <O extends RpcOp>(
    op: O,
    payload: RpcRequest<O>['payload']
  ): Promise<RpcResponse> => {
    const response = await runtime.handleRequest({
      id: `rpc_${String(++nextId)}`,
      dbName: 'queue',
      op,
      payload,
    });
    if (!response.ok) throw new Error(response.error.message);
    return response;
  };
  await send('run', { sql: 'CREATE TABLE moves (id TEXT)', values: [] });
  log.length = 0;
  const read = (name: string) =>
    send('query', { sql: `SELECT '${name}' AS name`, values: [] });
  const write = async (name: string) => {
    const begun = await send('beginTx', {});
    if (!begun.ok) return;
    const { result } = begun;
    if (
      typeof result !== 'object' ||
      result === null ||
      !('txId' in result) ||
      typeof result.txId !== 'string'
    )
      throw new Error('beginTx returned no transaction id');
    const { txId } = result;
    await send('txRun', {
      txId,
      sql: { sql: `INSERT INTO moves VALUES ('${name}')`, values: [] },
    });
    await send('commitTx', { txId });
  };
  return { log, send, read, write, close: () => runtime.close() };
}

function statementsOf(log: readonly string[]): string[] {
  return log
    .filter((sql) => !/^(BEGIN|COMMIT)$/.test(sql))
    .map((sql) => /'([^']+)'/.exec(sql)?.[1] ?? sql);
}

// regression: own-change-waits-behind-queued-reads
describe('a change the person makes while screens are reading', () => {
  test('does not wait for the reads already queued', async () => {
    const db = await openRuntime();
    const reads = ['a', 'b', 'c', 'd'].map((name) => db.read(name));
    await Promise.all([...reads, db.write('move')]);
    expect(statementsOf(db.log)).toEqual(['move', 'a', 'b', 'c', 'd']);
    await db.close();
  });

  test('keeps its place behind earlier writes', async () => {
    const db = await openRuntime();
    await Promise.all([
      db.read('a'),
      db.send('run', {
        sql: "INSERT INTO moves VALUES ('first')",
        values: [],
      }),
      db.read('b'),
      db.write('second'),
    ]);
    expect(statementsOf(db.log)).toEqual(['a', 'first', 'second', 'b']);
    await db.close();
  });

  test('cannot hold a queued read back without limit', async () => {
    const db = await openRuntime();
    const read = db.read('a');
    const writes = ['1', '2', '3', '4', '5', '6'].map((name) => db.write(name));
    await Promise.all([read, ...writes]);
    expect(statementsOf(db.log)).toEqual(['1', '2', '3', '4', 'a', '5', '6']);
    await db.close();
  });
});
