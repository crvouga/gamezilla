import { describe, expect, test } from 'bun:test';
import {
  field,
  flag,
  items,
  maybeNatural,
  naturals,
} from '@pkgs/db-indexes-formal-harness-ts/formal-json';
import {
  buildLean,
  leanVectors,
} from '@pkgs/db-indexes-formal-harness-ts/lean';
import { generateCandidates } from '@pkgs/db-indexes-root-shared-ts/candidates';
import { resolveConfig } from '@pkgs/db-indexes-root-shared-ts/config';
import {
  keyServes,
  predicateServes,
} from '@pkgs/db-indexes-root-shared-ts/schema-coverage';
import type { AccessPath } from '@pkgs/db-indexes-root-shared-ts/types';

type LeanShape = {
  readonly eqs: readonly number[];
  readonly rest: readonly number[];
  readonly pred: number | null;
};

function column(n: number): string {
  return n === 0 ? 'id' : `c${String(n)}`;
}

function predicate(n: number | null): string | null {
  return n === null ? null : `p${String(n)}`;
}

function shapeOf(value: unknown): LeanShape {
  return {
    eqs: naturals(field(value, 'eqs'), 'eqs'),
    rest: naturals(field(value, 'rest'), 'rest'),
    pred: maybeNatural(field(value, 'pred'), 'pred'),
  };
}

function accessPathOf(row: unknown): AccessPath {
  return {
    table: 't',
    equality: naturals(field(row, 'eq'), 'eq').map(column),
    range: naturals(field(row, 'range'), 'range').map(column),
    orderBy: naturals(field(row, 'order'), 'order').map(column),
    selectList: [],
    partialPredicate: null,
  };
}

function typescriptCandidate(path: AccessPath) {
  const { candidates } = generateCandidates(
    { ok: true, tables: ['t'], paths: [path] },
    { queryName: 'q', statementIndex: 0, weight: 1, config: resolveConfig() }
  );
  const found = candidates[0];
  return found === undefined
    ? null
    : {
        key: found.definition.columns.map((c) => c.name),
        equalityColumns: found.equalityColumns,
      };
}

function leanCandidate(value: unknown) {
  if (value === null) return null;
  const shape = shapeOf(value);
  return {
    key: [...shape.eqs, ...shape.rest].map(column),
    equalityColumns: shape.eqs.length,
  };
}

function typescriptServes(row: unknown): boolean {
  const shape = shapeOf(field(row, 'shape'));
  return (
    predicateServes(
      predicate(maybeNatural(field(row, 'pred'), 'pred')),
      predicate(shape.pred)
    ) &&
    keyServes(
      naturals(field(row, 'cols'), 'cols').map(column),
      [...shape.eqs, ...shape.rest].map(column),
      shape.eqs.length
    )
  );
}

describe('the TypeScript planner agrees with the proved Lean model', () => {
  const build = buildLean();
  const vectors: unknown = build.ok ? leanVectors() : null;

  test('candidate generation matches on every access path over three columns', () => {
    expect(build.ok, build.output).toBe(true);
    const paths = items(field(vectors, 'paths'), 'paths');
    expect(paths.length).toBe(13 * 40 * 13);
    for (const row of paths) {
      const path = accessPathOf(row);
      expect(typescriptCandidate(path), JSON.stringify(path)).toEqual(
        leanCandidate(field(row, 'candidate'))
      );
    }
  }, 300_000);

  test('index coverage matches on every candidate shape, index and predicate', () => {
    expect(build.ok, build.output).toBe(true);
    const rows = items(field(vectors, 'serves'), 'serves');
    expect(rows.length).toBeGreaterThanOrEqual(12_096);
    for (const row of rows) {
      expect(typescriptServes(row), JSON.stringify(row)).toBe(
        flag(field(row, 'serves'), 'serves')
      );
    }
  }, 300_000);
});
