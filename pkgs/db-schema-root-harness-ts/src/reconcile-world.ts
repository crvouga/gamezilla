import { present } from '@pkgs/assert-root-shared-ts/present';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { readPostgresCatalog } from '@pkgs/db-schema-postgres-shared-ts/catalog';
import { FORBIDDEN_SERVER_DDL } from '@pkgs/db-schema-postgres-shared-ts/emit';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { readSqliteCatalog } from '@pkgs/db-schema-sqlite-shared-ts/catalog';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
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
import { buildChain, type ChainVersion, type Mutation } from './schema-chain';

export const SIMULATED_ENGINES = ['postgres', 'sqlite'] as const;

export type EngineName = (typeof SIMULATED_ENGINES)[number];

export type WorldArgs = {
  readonly engine: EngineName;
  readonly mutations: readonly Mutation[];
};

type ColumnFacts = ReadonlyMap<string, string>;

type CatalogFacts = {
  readonly tables: ReadonlyMap<string, ColumnFacts>;
  readonly indexes: ReadonlySet<string>;
};

type RowFacts = Readonly<Record<string, string | number>>;

export type Outcome = {
  readonly version: number;
  readonly fault: Fault;
  readonly failed: boolean;
  readonly committed: boolean;
  readonly before: CatalogFacts;
  readonly after: CatalogFacts;
  readonly statements: readonly string[];
  readonly newest: number;
};

export type World = {
  readonly engine: EngineName;
  readonly chain: readonly ChainVersion[];
  readonly controller: ReturnType<typeof createFaultController>;
  readonly client: SqlClient;
  readonly introspect: () => Promise<CatalogFacts>;
  readonly reconciled: Set<number>;
  readonly deployed: Set<number>;
  readonly acked: Map<string, RowFacts>;
  readonly dispose: () => Promise<void>;
  nextRow: number;
  previous: CatalogFacts;
  outcome: Outcome | null;
  secondRunStatements: readonly string[] | null;
  readFailure: string | null;
};

const DDL =
  /^\s*(CREATE\s+(UNIQUE\s+)?INDEX|CREATE\s+TABLE|ALTER|DROP|UPDATE)/i;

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

function versionAt(world: World, version: number): ChainVersion {
  return present(world.chain[version], `chain version ${String(version)}`);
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

function sameColumns(a: CatalogFacts, b: CatalogFacts): boolean {
  if (a.tables.size !== b.tables.size) return false;
  for (const [name, columns] of a.tables) {
    const other = b.tables.get(name);
    if (other === undefined || other.size !== columns.size) return false;
    for (const [column, type] of columns)
      if (other.get(column) !== type) return false;
  }
  return true;
}

export const catalogOnlyGrows = defineProperty({
  name: 'catalogOnlyGrows',
  check: async (s: World) => {
    const now = await s.introspect();
    for (const [table, columns] of s.previous.tables) {
      const current = now.tables.get(table);
      if (current === undefined) throw new Error(`table ${table} disappeared`);
      for (const [column, type] of columns) {
        if (current.get(column) !== type)
          throw new Error(`column ${table}.${column} lost or changed: ${type}`);
      }
    }
    for (const index of s.previous.indexes) {
      if (!now.indexes.has(index))
        throw new Error(`valid index ${index} was dropped`);
    }
    s.previous = now;
  },
});

export const failedReconcileLeavesNoTrace = defineProperty({
  name: 'failedReconcileLeavesNoTrace',
  check: (s: World) => {
    const o = s.outcome;
    if (o === null || !o.failed || o.committed) return;
    if (s.engine === 'sqlite' && !sameCatalog(o.before, o.after))
      throw new Error('a failed sqlite reconcile changed the catalog');
    if (
      s.engine === 'postgres' &&
      !sameColumns(o.before, o.after) &&
      o.fault.kind !== 'fail' &&
      o.fault.kind !== 'lose-connection'
    )
      throw new Error('a failed postgres reconcile changed tables');
  },
});

function sameCatalog(a: CatalogFacts, b: CatalogFacts): boolean {
  return (
    sameColumns(a, b) &&
    a.indexes.size === b.indexes.size &&
    [...a.indexes].every((index) => b.indexes.has(index))
  );
}

function containsTarget(after: CatalogFacts, target: ChainVersion): boolean {
  return target.tables.every((table) => {
    const columns = after.tables.get(table.name);
    return (
      columns !== undefined && table.columns.every((c) => columns.has(c.name))
    );
  });
}

export const tablePhaseIsAtomic = defineProperty({
  name: 'tablePhaseIsAtomic',
  check: (s: World) => {
    const o = s.outcome;
    if (o === null || s.engine !== 'postgres' || !o.failed) return;
    const target = versionAt(s, o.version);
    const whole =
      sameColumns(o.before, o.after) || containsTarget(o.after, target);
    if (!whole) throw new Error('a failed table phase left a partial change');
    if (o.committed && !containsTarget(o.after, target))
      throw new Error('a committed reconcile is missing part of its schema');
  },
});

export const acknowledgedRowsSurvive = defineProperty({
  name: 'acknowledgedRowsSurvive',
  check: async (s: World) => {
    for (const [id, facts] of s.acked) {
      const rows = await s.client.query(
        sql<
          Record<string, unknown>
        >`SELECT * FROM ${ident('w')} WHERE id = ${id}`
      );
      const row = rows[0];
      if (row === undefined) throw new Error(`acknowledged row ${id} vanished`);
      for (const [column, value] of Object.entries(facts)) {
        if (String(row[column]) !== String(value))
          throw new Error(
            `row ${id}.${column} is ${String(row[column])}, not ${String(value)}`
          );
      }
    }
  },
});

export const deployedVersionsStaySupported = defineProperty({
  name: 'deployedVersionsStaySupported',
  check: async (s: World) => {
    if (s.readFailure !== null)
      throw new Error(`a deployed read failed: ${s.readFailure}`);
    const now = await s.introspect();
    for (const version of s.deployed) {
      const table = versionAt(s, version).tables[0];
      const columns = now.tables.get('w');
      for (const column of table?.columns ?? []) {
        if (columns?.get(column.name) === undefined)
          throw new Error(
            `deployed v${String(version)} lost column ${column.name}`
          );
      }
    }
  },
});

export const onlySafeStatementsRun = defineProperty({
  name: 'onlySafeStatementsRun',
  check: (s: World) => {
    const o = s.outcome;
    if (o === null) return;
    for (const statement of o.statements) {
      if (FORBIDDEN_SERVER_DDL.test(statement))
        throw new Error(`forbidden statement executed: ${statement}`);
      if (
        /\bDROP\s+TABLE\b|\bTRUNCATE\b|\bRENAME\b|\bDELETE\s+FROM\b/i.test(
          statement
        )
      )
        throw new Error(`destructive statement executed: ${statement}`);
    }
  },
});

export const successfulReconcileIsIdempotent = defineProperty({
  name: 'successfulReconcileIsIdempotent',
  check: (s: World) => {
    const second = s.secondRunStatements;
    if (second === null) return;
    const changes = second.filter((statement) => DDL.test(statement));
    if (changes.length > 0)
      throw new Error(
        `a repeated reconcile still changed state: ${changes.join('; ')}`
      );
  },
});

function isDeclaredBy(
  target: ChainVersion,
  name: string,
  column: string
): boolean {
  const declared = target.tables.find((table) => table.name === name);
  return (
    declared?.columns.some((c) => c.name === column) === true ||
    declared?.retired.some((c) => c.name === column) === true ||
    MANAGED.has(column)
  );
}

function assertNoUndeclaredColumns(o: Outcome, target: ChainVersion): void {
  for (const [name, columns] of o.after.tables) {
    const was = o.before.tables.get(name);
    for (const column of columns.keys()) {
      if (was?.has(column) === true) continue;
      if (!isDeclaredBy(target, name, column))
        throw new Error(
          `an older build added ${name}.${column} it does not declare`
        );
    }
  }
}

function assertIndexesKept(o: Outcome): void {
  for (const index of o.before.indexes) {
    if (!o.after.indexes.has(index))
      throw new Error('an older build dropped an index');
  }
}

export const olderBuildOnlyAddsWhatItDeclares = defineProperty({
  name: 'olderBuildOnlyAddsWhatItDeclares',
  check: (s: World) => {
    const o = s.outcome;
    if (o === null || o.failed) return;
    const newerExists = [...s.reconciled].some(
      (version) => version > o.version
    );
    if (!newerExists) return;
    const target = versionAt(s, o.version);
    assertNoUndeclaredColumns(o, target);
    assertIndexesKept(o);
  },
});

const MANAGED: ReadonlySet<string> = new Set([
  'id',
  'created_at',
  'updated_at',
  'deleted_at',
]);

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
