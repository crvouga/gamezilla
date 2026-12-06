import { cliClock, cliCreateId } from '@libs/db-shared-ts/cli-io';
import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { DefaultLockIdentityProvider } from '@pkgs/distributed-lock-server-ts/default-lock-identity-provider';
import { DistributedLockImplKv } from '@pkgs/distributed-lock-shared-ts/impl-kv';
import type { DistributedLock } from '@pkgs/distributed-lock-shared-ts/interface';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { SqlClientImplBunPostgres as SqlClientImplPostgresTcp } from '@pkgs/sql-client-postgres-server-ts/impl-bun-postgres';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { resolveDatabaseUrl } from './postgres-ping-source';

export interface DistributedLockConnection {
  readonly lock: DistributedLock;
  disconnect(): Promise<void>;
}

export async function buildDistributedLock(): Promise<DistributedLockConnection> {
  const url = await resolveDatabaseUrl();
  const sql = new SqlClientImplPostgresTcp(url, appPostgresDbScope());
  await sql.connect();
  try {
    await sql.run(raw("SET statement_timeout = '4s'"));
    await sql.run(raw("SET lock_timeout = '2s'"));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`[infra lock] session timeouts not applied (${msg})`);
  }
  const kvLogger = createLogger({
    name: 'infra-distributed-lock-kv',
    now: cliClock.now,
  });
  const kv = await KvImplPostgres.open({
    sqlClient: sql,
    logger: kvLogger,
    now: cliClock.now,
    skipReconcileIfPresent: true,
  });
  const lock = new DistributedLockImplKv(kv, {
    key: asKeyword('infra/distributed-lock'),
    identity: new DefaultLockIdentityProvider({
      now: cliClock.now,
      createId: cliCreateId,
    }),
  });
  return {
    lock,
    disconnect: () => sql.disconnect(),
  };
}
