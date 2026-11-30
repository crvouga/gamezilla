import { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export function createLlmPostgresKv(args: {
  readonly sqlClient: SqlClient;
  readonly now: () => number;
}): Kv {
  return new KvImplPostgres(args.sqlClient, args.now);
}
