// @io-wall-ok random
import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { SyntheticPopulationAdministration } from '@libs/synthetic-population-server-ts/synthetic-population-administration';
import { SyntheticPopulationRepository } from '@libs/synthetic-population-server-ts/synthetic-population-repository';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createPgPool } from '@pkgs/sql-client-postgres-server-ts/connect';
import { localPopulationConfig } from './local-population-config';

export async function configureLocalPopulation(
  databaseUrl: string,
  workers: number
) {
  const { pool, sqlClient } = createPgPool({
    connectionString: databaseUrl,
    dbScope: appPostgresDbScope(),
    max: 1,
  });
  try {
    const ports = {
      clock: wallClock,
      createId: () => crypto.randomUUID(),
      notify: () => Promise.resolve(),
    };
    const administration = new SyntheticPopulationAdministration(
      sqlClient,
      ports
    );
    const config = await new SyntheticPopulationRepository(
      sqlClient,
      ports
    ).config();
    const next = localPopulationConfig(config, workers);
    if (
      config.desired === next.desired &&
      config.capacityPerWorker === next.capacityPerWorker &&
      config.preferredVersion === next.preferredVersion
    ) {
      return;
    }
    const configured = await administration.configure(next, 'localhost-stack');
    if (configured === null)
      throw new Error('Local population configuration changed during startup');
  } finally {
    await pool.end();
  }
}
