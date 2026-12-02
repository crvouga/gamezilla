import { describe, expect, test } from 'bun:test';
import {
  catalogOf,
  catalogSpecArb,
  declaredOf,
  schemaSpecArb,
  type TableSpec,
} from '@pkgs/db-schema-root-harness-ts/schema-generators';
import {
  POSTGRES_CAPS,
  SQLITE_CAPS,
} from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import type { ServerOperation } from '@pkgs/db-schema-root-shared-ts/operations';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { simulatePlan } from '@pkgs/db-schema-root-shared-ts/simulate-plan';
import type {
  IntrospectedCatalog,
  ReadonlyDeclaredSchema,
} from '@pkgs/db-schema-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

type Engine = 'postgres' | 'sqlite';

const instance = schemaSpecArb.chain((specs) =>
  catalogSpecArb(specs.length).map((catalog) => ({ specs, catalog }))
);

function planFor(
  engine: Engine,
  declared: ReadonlyDeclaredSchema,
  input: IntrospectedCatalog
) {
  return engine === 'postgres'
    ? planServer(declared, input)
    : planClient(declared, input);
}

function afterPlan(
  engine: Engine,
  specs: readonly TableSpec[],
  catalog: IntrospectedCatalog
): {
  readonly ops: readonly ServerOperation[];
  readonly after: IntrospectedCatalog;
} | null {
  const plan = planFor(engine, declaredOf(specs), catalog);
  if (!plan.ok) return null;
  const caps = engine === 'postgres' ? POSTGRES_CAPS : SQLITE_CAPS;
  const simulated = simulatePlan(plan.operations, catalog, caps);
  if (!simulated.ok) throw new Error(simulated.violation.message);
  return { ops: plan.operations, after: simulated.catalog };
}

function expectMonotone(
  before: IntrospectedCatalog,
  after: IntrospectedCatalog
): void {
  for (const [name, table] of before.tables) {
    const next = after.tables.get(name);
    expect(next).toBeDefined();
    for (const col of table.columns) {
      const now = next?.columns.find((c) => c.name === col.name);
      expect(now?.type).toBe(col.type);
      if (col.nullable) expect(now?.nullable).toBe(true);
    }
  }
  for (const index of before.indexes) {
    if (index.invalid === true) continue;
    expect(after.indexes.some((ix) => ix.name === index.name)).toBe(true);
  }
}

function catalogSummary(catalog: IntrospectedCatalog): string {
  return JSON.stringify([
    [...catalog.tables.entries()].map(([n, t]) => [
      n,
      t.columns.map((x) => [x.name, x.type, x.nullable]),
    ]),
    catalog.indexes.map((ix) => [ix.name, ix.invalid === true]).sort(),
  ]);
}

function extraColumnDeviations(specs: readonly TableSpec[]) {
  return {
    tables: specs.map(() => ({
      present: true,
      deviations: Array.from({ length: 8 }, () => 'present' as const),
      extras: 1,
      missingRetired: false,
      invalidIndex: false,
      foreignIndex: false,
    })),
  };
}

function idempotenceProperty(engine: Engine): void {
  assertProperty(
    `${engine} idempotence`,
    fc.property(instance, ({ specs, catalog }) => {
      const first = afterPlan(engine, specs, catalogOf(engine, specs, catalog));
      if (first === null) return true;
      const second = afterPlan(engine, specs, first.after);
      expect(second?.ops).toEqual([]);
      return true;
    })
  );
}

function determinismProperty(engine: Engine): void {
  assertProperty(
    `${engine} determinism`,
    fc.property(instance, ({ specs, catalog }) => {
      const input = catalogOf(engine, specs, catalog);
      const run = () => {
        const plan = planFor(engine, declaredOf(specs), input);
        return plan.ok ? plan.operations : plan.drift;
      };
      expect(run()).toEqual(run());
      return true;
    })
  );
}

function permutationProperty(engine: Engine): void {
  assertProperty(
    `${engine} permutation`,
    fc.property(instance, ({ specs, catalog }) => {
      const input = catalogOf(engine, specs, catalog);
      const plan = (order: readonly TableSpec[]) => {
        const result = planFor(engine, declaredOf(order), input);
        return result.ok
          ? result.operations.map((op) => JSON.stringify(op)).sort()
          : 'drift';
      };
      expect(plan([...specs].reverse())).toEqual(plan(specs));
      return true;
    })
  );
}

function monotoneProperty(engine: Engine): void {
  assertProperty(
    `${engine} monotone`,
    fc.property(instance, ({ specs, catalog }) => {
      const before = catalogOf(engine, specs, catalog);
      const result = afterPlan(engine, specs, before);
      if (result !== null) expectMonotone(before, result.after);
      return true;
    })
  );
}

function permittedProperty(engine: Engine): void {
  const caps = engine === 'postgres' ? POSTGRES_CAPS : SQLITE_CAPS;
  assertProperty(
    `${engine} permitted`,
    fc.property(instance, ({ specs, catalog }) => {
      const result = afterPlan(
        engine,
        specs,
        catalogOf(engine, specs, catalog)
      );
      for (const op of result?.ops ?? []) {
        expect(caps.permittedOperations).toContain(op.kind);
        expect(op.kind).not.toMatch(/drop_table|rename|truncate|alter_type/);
      }
      return true;
    })
  );
}

function uniqueOnlyOnCreatedProperty(engine: Engine): void {
  assertProperty(
    `${engine} unique`,
    fc.property(instance, ({ specs, catalog }) => {
      const before = catalogOf(engine, specs, catalog);
      const result = afterPlan(engine, specs, before);
      if (result === null) return true;
      const created = new Set(
        result.ops.flatMap((op) =>
          op.kind === 'create_table' ? [op.table] : []
        )
      );
      for (const op of result.ops) {
        if (op.kind !== 'create_unique_index') continue;
        expect(created.has(op.table)).toBe(true);
      }
      return true;
    })
  );
}

describe.each(['postgres', 'sqlite'] as const)(
  '%s reconciliation properties',
  (engine) => {
    test('idempotent and convergent: a reconciled catalog needs no further work', () =>
      idempotenceProperty(engine));

    test('deterministic: the same input always produces the same plan', () =>
      determinismProperty(engine));

    test('order-insensitive: table declaration order changes the order of blocks, never their content', () =>
      permutationProperty(engine));

    test('monotone: nothing a supported application relied on is lost or retyped', () =>
      monotoneProperty(engine));

    test('only permitted, non-destructive operations are ever planned', () =>
      permittedProperty(engine));

    test('a reconciled catalog declares uniqueness only on tables the plan created', () =>
      uniqueOnlyOnCreatedProperty(engine));
  }
);

describe('postgres: plans split by phase compose to the single plan', () => {
  test('table phase then index phase equals the all-at-once plan', () => {
    assertProperty(
      'phase composition',
      fc.property(instance, ({ specs, catalog }) => {
        const input = catalogOf('postgres', specs, catalog);
        const declared = declaredOf(specs);
        const all = planServer(declared, input);
        const tables = planServer(declared, input, { operations: 'table' });
        if (!all.ok || !tables.ok) return true;
        const mid = simulatePlan(tables.operations, input, POSTGRES_CAPS);
        if (!mid.ok) throw new Error(mid.violation.message);
        const indexes = planServer(declared, mid.catalog, {
          operations: 'index',
        });
        if (!indexes.ok)
          throw new Error('index phase refused after the table phase');
        const finish = simulatePlan(
          [...tables.operations, ...indexes.operations],
          input,
          POSTGRES_CAPS
        );
        const whole = simulatePlan(all.operations, input, POSTGRES_CAPS);
        if (!finish.ok || !whole.ok) throw new Error('simulation refused');
        expect(catalogSummary(finish.catalog)).toBe(
          catalogSummary(whole.catalog)
        );
        return true;
      })
    );
  });
});

describe('dangerous deviations are refused', () => {
  test('an undeclared column on postgres is drift, an undeclared column on sqlite is kept', () => {
    assertProperty(
      'extra column',
      fc.property(schemaSpecArb, (specs) => {
        const extra = extraColumnDeviations(specs);
        const pg = planServer(
          declaredOf(specs),
          catalogOf('postgres', specs, extra)
        );
        expect(pg.ok).toBe(false);
        const lite = planClient(
          declaredOf(specs),
          catalogOf('sqlite', specs, extra)
        );
        if (lite.ok) {
          for (const op of lite.operations) expect(op.kind).not.toMatch(/drop/);
        }
        return true;
      })
    );
  });
});
