import { listOnlineNow } from '@libs/observatory-server-ts/online-now-list';
import type {
  ObservatoryPorts,
  SyntheticPopulationPort,
  SyntheticPopulationPortFactory,
  SyntheticUserOfAccount,
} from '@libs/observatory-server-ts/ports';
import type { OnlineNowFilter } from '@libs/observatory-shared-ts/live-session';
import { OBSERVATORY_TABLES } from '@libs/observatory-shared-ts/tables';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';

export function testPopulation() {
  const syntheticUsers = new Map<string, SyntheticUserOfAccount>();
  const watchesStarted: Record<string, string>[] = [];
  const port: SyntheticPopulationPort = {
    syntheticUsersOf: async (_tx, accountIds) =>
      new Map(
        accountIds.flatMap((id) => {
          const user = syntheticUsers.get(id);
          return user === undefined ? [] : [[id, user] as const];
        })
      ),
    recordWatchStarted: async (_tx, watch) => {
      watchesStarted.push({ ...watch });
    },
  };
  const factory: SyntheticPopulationPortFactory = () => port;
  return {
    port,
    factory,
    syntheticUsers,
    watchesStarted: () => [...watchesStarted],
  };
}

export async function observatoryFixture() {
  const { clock } = createHarnessClock({ startMs: Date.UTC(2026, 0, 1) });
  const { createId } = createHarnessIds(213);
  const db = SqlClientImplMockingbirdSqlite.open({
    seed: 213,
    now: () => new Date(clock.now()),
  });
  await reconcileSqliteSchema(
    db,
    registerTables([...OBSERVATORY_TABLES, ...PROFILE_TABLES])
  );
  const population = testPopulation();
  const notices: string[] = [];
  const ports: ObservatoryPorts = {
    clock,
    createId,
    population: population.port,
    presenceChanged: async () => {
      notices.push('presence');
    },
    frameChanged: async () => {
      notices.push('frame');
    },
  };
  return {
    db,
    clock,
    createId,
    ports,
    populationFactory: population.factory,
    syntheticUsers: population.syntheticUsers,
    onlineNow: (filter: OnlineNowFilter = 'everyone') =>
      listOnlineNow(db, population.port, { nowMs: clock.now(), filter }),
    watchesStarted: population.watchesStarted,
    notices: () => [...notices],
  };
}
