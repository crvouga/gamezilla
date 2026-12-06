import { FORBIDDEN_SERVER_DDL } from '@pkgs/db-schema-postgres-shared-ts/emit';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import sql, { ident, join } from '@pkgs/sql-root-shared-ts/sql';
import { querySqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import type { CatalogFacts, Outcome, World } from './reconcile-world-model';
import { versionAt } from './reconcile-world-model';
import type { ChainVersion } from './schema-chain';

const DDL =
  /^\s*(CREATE\s+(UNIQUE\s+)?INDEX|CREATE\s+TABLE|ALTER|DROP|UPDATE)/i;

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
    const ids = [...s.acked.keys()];
    const fetched = await querySqlChunks(ids, 200, (chunk) =>
      s.client.query(
        sql<
          Record<string, unknown>
        >`SELECT * FROM ${ident('w')} WHERE id IN (${join(chunk)})`
      )
    );
    const byId = new Map<string, Record<string, unknown>>();
    for (const row of fetched) byId.set(String(row['id']), row);
    for (const [id, facts] of s.acked) {
      const row = byId.get(id);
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
