import { expect, test } from 'bun:test';
import { extractAppWorkload } from '@libs/runtime-server-ts/app-workload';
import { appSchema } from '@libs/runtime-shared-ts/app-schema';
import {
  MIGRATE_RECONCILE_CONFIG,
  resolveConfig,
} from '@pkgs/db-indexes-root-shared-ts/config';
import { parseWithNodeSqlParser } from '@pkgs/db-indexes-root-shared-ts/parse-node-sql';
import { planIndexes } from '@pkgs/db-indexes-root-shared-ts/plan';
import type {
  Candidate,
  DbPort,
  IndexInfo,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { entityStoreSchema } from '@pkgs/entity-store-shared-ts/tables';
import { matchmakingSchema } from '@pkgs/matchmaking-sql-shared-ts/tables';
import { outboxSchema } from '@pkgs/outbox-shared-ts/tables';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

const SCHEMAS = [
  appSchema,
  syncEngineServerSchema,
  outboxSchema,
  matchmakingSchema,
  entityStoreSchema,
];

function declared(
  name: string,
  table: string,
  columns: readonly string[],
  options: { readonly unique?: boolean; readonly predicate?: string } = {}
): IndexInfo {
  return {
    name,
    table,
    columns,
    include: [],
    predicate: options.predicate ?? null,
    isUnique: options.unique === true,
    isPrimary: name.endsWith('_pkey'),
    isValid: true,
    isOwned: false,
  };
}

function declaredIndexes(): IndexInfo[] {
  return SCHEMAS.flatMap((schema) => {
    const snap = schema.snapshot();
    return [
      ...Object.keys(snap.tables).map((table) =>
        declared(`${table}_pkey`, table, ['id'], { unique: true })
      ),
      ...snap.indexes.map(([table, ...columns]) =>
        declared(`ix_${table}_${columns.join('_')}`, table, columns)
      ),
      ...snap.uniqueIndexes.map(([table, ...columns]) =>
        declared(`ux_${table}_${columns.join('_')}`, table, columns, {
          unique: true,
        })
      ),
      ...(snap.partialIndexes ?? []).map((ix) =>
        declared(
          `px_${ix.table}_${ix.columns.join('_')}`,
          ix.table,
          ix.columns,
          {
            predicate: ix.whereNull.map((c) => `${c} IS NULL`).join(' AND '),
          }
        )
      ),
    ];
  });
}

function unavailable(): never {
  throw new Error('static index plan must not touch a database');
}

function staticPort(indexes: readonly IndexInfo[]): DbPort {
  const tables = [...new Set(indexes.map((ix) => ix.table))];
  return {
    introspectIndexes: async () => [...indexes],
    introspectTables: async () =>
      tables.map((name) => ({ name, estimatedRows: 1_000_000 })),
    readIndexUsage: async () => [],
    readOwnedMeta: async () => [],
    writeOwnedMeta: unavailable,
    evaluateCandidates: async () => [],
    execute: unavailable,
    parseStatement: (sql) => parseWithNodeSqlParser(sql, 'PostgreSQL'),
    holdReconcileLease: unavailable,
    releaseReconcileLease: unavailable,
  };
}

type Shape = {
  readonly name: string;
  readonly table: string;
  readonly columns: readonly string[];
  readonly predicate: string | null;
  readonly declared: boolean;
};

function shapeOf(candidate: Candidate): Shape {
  return {
    name: candidate.name,
    table: candidate.definition.table,
    columns: candidate.definition.columns.map((c) => c.name),
    predicate: candidate.definition.predicate,
    declared: false,
  };
}

function prefixCovers(covering: Shape, index: Shape): boolean {
  return (
    covering.name !== index.name &&
    covering.table === index.table &&
    (covering.predicate === null || covering.predicate === index.predicate) &&
    index.columns.length <= covering.columns.length &&
    index.columns.every((column, i) => covering.columns[i] === column)
  );
}

const indexes = declaredIndexes();
const plan = await planIndexes({
  manifest: await extractAppWorkload(),
  db: staticPort(indexes),
  clock: { now: () => 0 },
  config: resolveConfig(MIGRATE_RECONCILE_CONFIG),
});
const planned = plan.desired.map(shapeOf);
const nonUniqueDeclared: Shape[] = indexes
  .filter((ix) => !(ix.isUnique || ix.isPrimary))
  .map((ix) => ({ ...ix, declared: true }));
const everyIndex: Shape[] = [
  ...indexes.map((ix) => ({ ...ix, declared: true })),
  ...planned,
];

function describe(shape: Shape): string {
  const where = shape.predicate === null ? '' : ` WHERE ${shape.predicate}`;
  return `${shape.name} ${shape.table}(${shape.columns.join(', ')})${where}`;
}

test('no planned workload index is redundant with a declared or planned index', () => {
  const redundant = planned.flatMap((index) =>
    everyIndex
      .filter((other) => prefixCovers(other, index))
      .map((other) => `${describe(index)} is covered by ${describe(other)}`)
  );
  expect(redundant).toEqual([]);
});

test('no planned workload index makes a declared index redundant', () => {
  const shadowed = nonUniqueDeclared.flatMap((index) =>
    planned
      .filter((other) => prefixCovers(other, index))
      .map((other) => `${describe(index)} is covered by ${describe(other)}`)
  );
  expect(shadowed).toEqual([]);
});

test('no planned workload index duplicates the primary key', () => {
  expect(
    planned.filter((index) => index.columns[0] === 'id').map(describe)
  ).toEqual([]);
});

test('the spaces lobby reads open spaces newest first from an index', () => {
  const lobby = planned.filter(
    (index) =>
      index.table === 'spaces' &&
      new Set(index.columns.slice(0, 2)).size === 2 &&
      index.columns
        .slice(0, 2)
        .every((c) => c === 'stopped_at' || c === 'ended_at') &&
      index.columns[2] === 'updated_at'
  );
  expect(lobby.map(describe)).toHaveLength(1);
});
