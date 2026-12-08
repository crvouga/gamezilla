import type { Clock } from '@pkgs/clock-shared-ts/types';
import { getHarnessSqlEngines } from './sql-engines';
import type { HarnessSql } from './sql-types';

export async function openFreshHarnessClientSql(
  logicalName: string,
  clock: Clock,
  seed?: number | bigint
): Promise<HarnessSql> {
  return getHarnessSqlEngines().openClient({
    logicalName,
    clock,
    ...(seed === undefined ? {} : { seed }),
  });
}

export async function openFreshHarnessServerSql(
  logicalName: string,
  clock: Clock,
  seed?: number | bigint
): Promise<HarnessSql> {
  return getHarnessSqlEngines().openServer({
    logicalName,
    clock,
    ...(seed === undefined ? {} : { seed }),
  });
}

export async function openHarnessServerSqlFromSeedBytes(
  logicalName: string,
  clock: Clock,
  seedBytes: Uint8Array
): Promise<HarnessSql> {
  return getHarnessSqlEngines().openServer({
    logicalName,
    clock,
    seedBytes,
  });
}
