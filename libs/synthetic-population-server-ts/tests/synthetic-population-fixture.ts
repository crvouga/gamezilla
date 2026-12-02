import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { LeaseRepository } from '@libs/synthetic-population-server-ts/lease-repository';
import { SyntheticPopulationAdministration } from '@libs/synthetic-population-server-ts/synthetic-population-administration';
import { SyntheticPopulationController } from '@libs/synthetic-population-server-ts/synthetic-population-controller';
import { SyntheticPopulationRepository } from '@libs/synthetic-population-server-ts/synthetic-population-repository';
import { SyntheticPopulationSession } from '@libs/synthetic-population-server-ts/synthetic-population-session';
import { DEFAULT_SYNTHETIC_POPULATION_CONFIG } from '@libs/synthetic-population-shared-ts/config';
import { SYNTHETIC_POPULATION_TABLES } from '@libs/synthetic-population-shared-ts/tables';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { required } from './required';

type FixtureOptions = { readonly engine?: boolean };

async function openDatabase(
  clock: ReturnType<typeof createHarnessClock>['clock'],
  options: FixtureOptions
) {
  const db = SqlClientImplMockingbirdSqlite.open({
    seed: 213,
    now: () => new Date(clock.now()),
  });
  await reconcileSqliteSchema(
    db,
    registerTables(
      uniqueTables([
        ...SYNTHETIC_POPULATION_TABLES,
        ...PROFILE_TABLES,
        ...(options.engine === true ? BILLING_TABLES : []),
      ])
    )
  );
  if (options.engine === true)
    await reconcileSqliteSchema(db, syncEngineServerSchema);
  return db;
}

export async function syntheticPopulationFixture(
  desired = 1,
  options: FixtureOptions = {}
) {
  const { clock, timers } = createHarnessClock({
    startMs: Date.UTC(2026, 0, 1),
  });
  const { createId } = createHarnessIds(213);
  const db = await openDatabase(clock, options);
  let notifications = 0;
  let sequence = 0;
  const ports = {
    clock,
    createId,
    notify: async () => {
      notifications += 1;
    },
  };
  const admin = new SyntheticPopulationAdministration(db, ports);
  const controller = new SyntheticPopulationController(db, ports);
  await admin.configure(
    { ...DEFAULT_SYNTHETIC_POPULATION_CONFIG, desired, capacityPerWorker: 2 },
    createId()
  );
  const workers: readonly [string, string] = [createId(), createId()];
  const heartbeat = (workerId: string, version = 'v1', draining = false) =>
    controller.heartbeat({
      workerId,
      version,
      capacity: 2,
      draining,
      memoryBytes: 1000,
      cpuMilliseconds: 0,
      leaseFailures: 0,
    });
  for (const worker of workers) await heartbeat(worker);
  return {
    clock,
    timers,
    createId,
    db,
    ports,
    admin,
    controller,
    repo: new SyntheticPopulationRepository(db, ports),
    leases: new LeaseRepository(db, ports),
    sessions: new SyntheticPopulationSession(db, ports),
    workers,
    heartbeat,
    claim: async (workerId: string) =>
      required(await controller.claim(workerId), 'an assignment to claim'),
    nextSequence: () => {
      sequence += 1;
      return sequence;
    },
    notifications: () => notifications,
  };
}

export type PopulationFixture = Awaited<
  ReturnType<typeof syntheticPopulationFixture>
>;

export async function usingPopulation<T>(
  desired: number,
  options: FixtureOptions,
  body: (fixture: PopulationFixture) => Promise<T>
): Promise<T> {
  const fixture = await syntheticPopulationFixture(desired, options);
  try {
    return await body(fixture);
  } finally {
    await fixture.db.disconnect();
  }
}
