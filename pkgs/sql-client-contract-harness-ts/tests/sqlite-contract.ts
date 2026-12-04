import { afterEach, beforeEach } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { disconnectQuietly } from './harness-helpers';
import { registerSqliteDdlTests } from './sqlite-contract-ddl';
import { registerSqliteQueryTests } from './sqlite-contract-query';
import { registerSqliteReturningTests } from './sqlite-contract-returning';
import { registerSqliteTxnTests } from './sqlite-contract-txn';
import { registerSqliteUpsertTests } from './sqlite-contract-upsert';

export function runSqliteContractTests(
  factory: () => SqlClient | Promise<SqlClient>
): void {
  let client: SqlClient;

  beforeEach(async () => {
    client = await Promise.resolve(factory());
    await client.connect();
  });

  afterEach(async () => {
    await disconnectQuietly(client, 'sqlite contract');
  });

  const getClient = (): SqlClient => client;
  registerSqliteDdlTests(getClient);
  registerSqliteReturningTests(getClient);
  registerSqliteUpsertTests(getClient);
  registerSqliteQueryTests(getClient);
  registerSqliteTxnTests(getClient);
}
