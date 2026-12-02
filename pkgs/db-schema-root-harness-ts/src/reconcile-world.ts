import { present } from '@pkgs/assert-root-shared-ts/present';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { readPostgresCatalog } from '@pkgs/db-schema-postgres-shared-ts/catalog';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { readSqliteCatalog } from '@pkgs/db-schema-sqlite-shared-ts/catalog';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import { gen } from '@pkgs/harness-root-shared-ts/fast-check';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql, { ident, join } from '@pkgs/sql-root-shared-ts/sql';
import fc from 'fast-check';
import {
  createFaultController,
  type Fault,
  faultyClient,
} from './fault-client';
import type {
  CatalogFacts,
  ColumnFacts,
  EngineName,
  World,
  WorldArgs,
} from './reconcile-world-model';
import { SIMULATED_ENGINES, versionAt } from './reconcile-world-model';
import {
  acknowledgedRowsSurvive,
  catalogOnlyGrows,
  deployedVersionsStaySupported,
  failedReconcileLeavesNoTrace,
  olderBuildOnlyAddsWhatItDeclares,
  onlySafeStatementsRun,
  successfulReconcileIsIdempotent,
  tablePhaseIsAtomic,
} from './reconcile-world-properties';
import { buildChain, type ChainVersion, type Mutation } from './schema-chain';

function tableNames(chain: readonly ChainVersion[]): readonly string[] {
  const last = chain.at(-1);
  return last === undefined ? [] : last.tables.map((table) => table.name);
}

async function introspectPostgres(
  client: PostgresSqlClient,
  chain: readonly ChainVersion[]
): Promise<CatalogFacts> {
  const last = present(chain.at(-1), 'last chain version');
  const catalog = await readPostgresCatalog(client, last.schema._declared);
  return toFacts(catalog.tables, catalog.indexes);
}

async function introspectSqlite(
  client: SqlClient,
  chain: readonly ChainVersion[]
): Promise<CatalogFacts> {
  const catalog = await readSqliteCatalog(client, new Set(tableNames(chain)));
  return toFacts(catalog.tables, catalog.indexes);
}

function toFacts(
  tables: ReadonlyMap<
    string,
    {
      readonly columns: readonly {
        readonly name: string;
        readonly type: string;
        readonly physical: string;
      }[];
    }
  >,
  indexes: readonly { readonly name: string; readonly invalid?: boolean }[]
): CatalogFacts {
  const out = new Map<string, ColumnFacts>();
  for (const [name, table] of tables) {
    out.set(
      name,
      new Map(
        table.columns.map((col) => [
          col.name,
          `${String(col.type)}/${col.physical}`,
        ])
      )
    );
  }
  return {
    tables: out,
    indexes: new Set(
      indexes.filter((ix) => ix.invalid !== true).map((ix) => ix.name)
    ),
  };
}

export async function openWorld(args: WorldArgs): Promise<World> {
  const chain = buildChain(args.mutations);
  const controller = createFaultController();
  if (args.engine === 'postgres') {
    const bundle = await createMockingbirdPostgresTestClient('dst_world');
    const base = bundle.sqlClient;
    const client = faultyClient(base, controller);
    const introspect = () => introspectPostgres(base, chain);
    return {
      engine: 'postgres',
      chain,
      controller,
      client,
      introspect,
      reconciled: new Set(),
      deployed: new Set(),
      acked: new Map(),
      dispose: () => bundle.close(),
      nextRow: 0,
      previous: { tables: new Map(), indexes: new Set() },
      outcome: null,
      secondRunStatements: null,
      readFailure: null,
    };
  }
  const base = SqlClientImplBunSqlite.openMemory();
  await base.connect();
  return {
    engine: 'sqlite',
    chain,
    controller,
    client: faultyClient(base, controller),
    introspect: () => introspectSqlite(base, chain),
    reconciled: new Set(),
    deployed: new Set(),
    acked: new Map(),
    dispose: () => base.disconnect(),
    nextRow: 0,
    previous: { tables: new Map(), indexes: new Set() },
    outcome: null,
    secondRunStatements: null,
    readFailure: null,
  };
}

export async function reconcileOnce(
  world: World,
  version: number
): Promise<void> {
  const target = versionAt(world, version);
  if (world.engine === 'postgres') {
    await reconcilePostgresSchema(
      world.client,
      target.schema,
      createPostgresDbScope('dst_world'),
      { indexPhase: 'inline' }
    );
    return;
  }
  await reconcileSqliteSchema(world.client, target.schema);
}

function declaredColumns(world: World, version: number): readonly string[] {
  const table = versionAt(world, version).tables[0];
  return table === undefined ? [] : table.columns.map((column) => column.name);
}

function columnType(world: World, version: number, name: string): string {
  const table = versionAt(world, version).tables[0];
  return table?.columns.find((column) => column.name === name)?.type ?? 'text';
}

const faultArb: fc.Arbitrary<Fault> = fc.oneof(
  { arbitrary: fc.constant<Fault>({ kind: 'none' }), weight: 5 },
  {
    arbitrary: fc
      .integer({ min: 1, max: 14 })
      .map((at): Fault => ({ kind: 'fail', at })),
    weight: 3,
  },
  {
    arbitrary: fc
      .integer({ min: 1, max: 14 })
      .map((at): Fault => ({ kind: 'lose-connection', at })),
    weight: 1,
  },
  { arbitrary: fc.constant<Fault>({ kind: 'ambiguous-commit' }), weight: 1 }
);

export const reconcile = defineAction({
  name: 'reconcile',
  weight: 6,
  sample: (s: World) =>
    gen(fc.tuple(fc.integer({ min: 0, max: s.chain.length - 1 }), faultArb)),
  act: async (s: World, version: number, fault: Fault) => {
    const before = await s.introspect();
    s.controller.arm(fault);
    let failed = false;
    try {
      await reconcileOnce(s, version);
    } catch {
      failed = true;
    }
    const statements = [...s.controller.statements];
    const committed = s.controller.committed;
    s.controller.disarm();
    const after = await s.introspect();
    s.secondRunStatements = null;
    if (!failed) {
      s.reconciled.add(version);
      s.controller.arm({ kind: 'none' });
      await reconcileOnce(s, version);
      s.secondRunStatements = [...s.controller.statements];
      s.controller.disarm();
    }
    s.outcome = {
      version,
      fault,
      failed,
      committed,
      before,
      after,
      statements,
      newest: Math.max(-1, ...s.reconciled),
    };
  },
});

export const deploy = defineAction({
  name: 'deploy',
  weight: 2,
  enabled: (s: World) => [...s.reconciled].some((v) => !s.deployed.has(v)),
  sample: (s: World) => (rng) => {
    const open = [...s.reconciled].filter((v) => !s.deployed.has(v));
    return present(open[Math.floor(rng.next() * open.length)], 'open version');
  },
  act: (s: World, version: number) => {
    s.deployed.add(version);
    s.outcome = null;
  },
});

export const rollback = defineAction({
  name: 'rollback',
  weight: 1,
  enabled: (s: World) => s.deployed.size > 1,
  sample: (s: World) => (rng) => {
    const live = [...s.deployed];
    return present(live[Math.floor(rng.next() * live.length)], 'live version');
  },
  act: (s: World, version: number) => {
    s.deployed.delete(version);
    s.outcome = null;
  },
});

export const write = defineAction({
  name: 'write',
  weight: 4,
  enabled: (s: World) => s.deployed.size > 0,
  sample: (s: World) => (rng) => {
    const live = [...s.deployed];
    return present(live[Math.floor(rng.next() * live.length)], 'live version');
  },
  act: async (s: World, version: number) => {
    const id = `row-${String(s.nextRow)}`;
    s.nextRow += 1;
    const columns = declaredColumns(s, version);
    const facts: Record<string, string | number> = {};
    for (const column of columns) {
      facts[column] =
        columnType(s, version, column) === 'integer' ? s.nextRow : `v-${id}`;
    }
    const names = ['id', ...columns];
    const values = [id, ...columns.map((column) => facts[column])];
    await s.client.run(
      sql`INSERT INTO ${ident('w')} (${join(
        names.map((n) => ident(n)),
        ', '
      )}) VALUES (${join(
        values.map((v) => sql`${v}`),
        ', '
      )})`
    );
    s.acked.set(id, facts);
    s.outcome = null;
  },
});

export const read = defineAction({
  name: 'read',
  weight: 2,
  enabled: (s: World) => s.deployed.size > 0,
  sample: (s: World) => (rng) => {
    const live = [...s.deployed];
    return present(live[Math.floor(rng.next() * live.length)], 'live version');
  },
  act: async (s: World, version: number) => {
    const columns = declaredColumns(s, version);
    try {
      await s.client.query(
        sql<Record<string, unknown>>`SELECT ${join(
          ['id', ...columns].map((n) => ident(n)),
          ', '
        )} FROM ${ident('w')}`
      );
      s.readFailure = null;
    } catch (error) {
      s.readFailure = error instanceof Error ? error.message : String(error);
    }
    s.outcome = null;
  },
});

export const reconcileWorld = defineSystem({
  name: 'db-schema-reconcile',
  args: { engine: 'postgres', mutations: [] },
  sample: () =>
    gen(
      fc.record({
        engine: fc.constantFrom<EngineName>(...SIMULATED_ENGINES),
        mutations: fc.array(mutationArb(), { minLength: 2, maxLength: 6 }),
      })
    ),
  create: (_session, args: WorldArgs) => openWorld(args),
  runtimes: [
    defineRuntime({
      default: true,
      name: 'virtual',
      create: () => virtualTimeRuntime(),
    }),
  ],
  actions: [reconcile, deploy, rollback, write, read],
  properties: [
    catalogOnlyGrows,
    failedReconcileLeavesNoTrace,
    tablePhaseIsAtomic,
    acknowledgedRowsSurvive,
    deployedVersionsStaySupported,
    onlySafeStatementsRun,
    successfulReconcileIsIdempotent,
    olderBuildOnlyAddsWhatItDeclares,
  ],
});

function mutationArb(): fc.Arbitrary<Mutation> {
  return fc.oneof(
    fc.record({
      kind: fc.constant('addColumn' as const),
      table: fc.nat(3),
      type: fc.constantFrom('text' as const, 'integer' as const),
      backfilled: fc.boolean(),
    }),
    fc.record({ kind: fc.constant('addTable' as const), unique: fc.boolean() }),
    fc.record({
      kind: fc.constant('retireColumn' as const),
      table: fc.nat(3),
      column: fc.nat(3),
    }),
    fc.record({
      kind: fc.constant('addIndex' as const),
      table: fc.nat(3),
      column: fc.nat(3),
    })
  );
}
