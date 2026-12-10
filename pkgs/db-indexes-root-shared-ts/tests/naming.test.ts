import { describe, expect, test } from 'bun:test';
import { resolveConfig } from '@pkgs/db-indexes-root-shared-ts/config';
import {
  consolidateCandidates,
  isPrefixCovered,
} from '@pkgs/db-indexes-root-shared-ts/consolidate';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import {
  definitionsEqual,
  ownedIndexName,
} from '@pkgs/db-indexes-root-shared-ts/naming';
import type {
  Candidate,
  IndexDefinition,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const arbCol = fc
  .stringMatching(/^[a-z][a-z0-9_]{0,15}$/)
  .filter((s) => s.length > 0);

const arbDef: fc.Arbitrary<IndexDefinition> = fc
  .record({
    table: fc.constantFrom('notes', 'users', 'spaces', 'friends_requests'),
    col: arbCol,
    include: fc.array(arbCol, { maxLength: 2 }),
    predicate: fc.constantFrom(null, 'deleted_at IS NULL'),
  })
  .map(({ table, col, include, predicate }) => ({
    table,
    columns: [{ name: col, order: 'asc' as const }],
    include: [...new Set(include)].sort(),
    predicate,
  }));

describe('naming PBT', () => {
  test('equal canonical → equal name; unequal → unequal name', () => {
    assertProperty(
      'naming collision',
      fc.property(arbDef, arbDef, (a, b) => {
        const na = ownedIndexName(a);
        const nb = ownedIndexName(b);
        if (definitionsEqual(a, b)) {
          expect(na).toBe(nb);
        } else {
          expect(na).not.toBe(nb);
        }
        expect(na.startsWith('autoidx_')).toBe(true);
      }),
      { numRuns: 50 }
    );
  });
});

describe('fingerprint PBT', () => {
  test('whitespace perturbation stable', () => {
    assertProperty(
      'fingerprint stable',
      fc.property(
        fc.constantFrom(
          'SELECT id FROM notes WHERE user_id = ?',
          'SELECT a, b FROM t WHERE x = ? AND y > ?',
          'SELECT id FROM friends_requests WHERE from_user_id = ? OR to_user_id = ?'
        ),
        (sql) => {
          const padded = `  ${sql}  \n`;
          const commented = `${sql}\n-- trailing`;
          expect(fingerprintSql(sql)).toBe(fingerprintSql(padded));
          expect(fingerprintSql(sql)).toBe(fingerprintSql(commented));
        }
      ),
      { numRuns: 20 }
    );
  });
});

describe('consolidation PBT', () => {
  test('prefix coverage reflexive and longer-covers-shorter', () => {
    const short: Candidate = {
      name: ownedIndexName({
        table: 'notes',
        columns: [{ name: 'user_id', order: 'asc' }],
        include: [],
        predicate: null,
      }),
      definition: {
        table: 'notes',
        columns: [{ name: 'user_id', order: 'asc' }],
        include: [],
        predicate: null,
      },
      sourceQuery: 'q',
      sourceStatementIndex: 0,
      weight: 1,
    };
    const longer: Candidate = {
      name: ownedIndexName({
        table: 'notes',
        columns: [
          { name: 'user_id', order: 'asc' },
          { name: 'created_at', order: 'asc' },
        ],
        include: [],
        predicate: null,
      }),
      definition: {
        table: 'notes',
        columns: [
          { name: 'user_id', order: 'asc' },
          { name: 'created_at', order: 'asc' },
        ],
        include: [],
        predicate: null,
      },
      sourceQuery: 'q',
      sourceStatementIndex: 0,
      weight: 1,
    };
    expect(isPrefixCovered(short, short)).toBe(true);
    expect(isPrefixCovered(longer, short)).toBe(true);
    expect(isPrefixCovered(short, longer)).toBe(false);
  });
});

function workloadCandidate(
  columns: Candidate['definition']['columns'],
  include: readonly string[]
): Candidate {
  const definition = { table: 'notes', columns, include, predicate: null };
  return {
    name: ownedIndexName(definition),
    definition,
    weight: 1,
    sourceQuery: 'notes',
    sourceStatementIndex: 0,
  };
}

test('consolidation folds a shorter index payload into the index that covers its key', () => {
  const shorter = workloadCandidate(
    [{ name: 'owner_id', order: 'asc' }],
    ['title']
  );
  const longer = workloadCandidate(
    [...shorter.definition.columns, { name: 'created_at', order: 'asc' }],
    []
  );
  const config = resolveConfig({
    minTableRows: 0,
    requireEvalImprovement: false,
  });
  const tables = [{ name: 'notes', estimatedRows: 100 }];
  const folded = workloadCandidate(longer.definition.columns, ['title']);
  expect(
    consolidateCandidates([shorter, longer], [], tables, config).kept.map(
      (c) => c.name
    )
  ).toEqual([folded.name]);
  const covering = workloadCandidate(longer.definition.columns, ['title']);
  expect(
    consolidateCandidates([shorter, covering], [], tables, config).kept
  ).toEqual([covering]);
});

test('consolidation preserves operator class and collation requirements', () => {
  const shorter = workloadCandidate([{ name: 'owner_id', order: 'asc' }], []);
  const differentOpclass = workloadCandidate(
    [{ name: 'owner_id', order: 'asc', opclass: 'text_pattern_ops' }],
    []
  );
  const differentCollation = workloadCandidate(
    [{ name: 'owner_id', order: 'asc', collation: 'C' }],
    []
  );
  expect(isPrefixCovered(differentOpclass, shorter)).toBe(false);
  expect(isPrefixCovered(differentCollation, shorter)).toBe(false);
});

test('consolidation keeps one index per key when payloads exceed the include budget', () => {
  const columns: Candidate['definition']['columns'] = [
    { name: 'owner_id', order: 'asc' },
  ];
  const first = workloadCandidate(columns, ['title']);
  const second = workloadCandidate(columns, ['slug']);
  const config = resolveConfig({
    minTableRows: 0,
    requireEvalImprovement: false,
    maxIncludeColumns: 1,
  });
  const tables = [{ name: 'notes', estimatedRows: 100 }];
  const kept = consolidateCandidates([first, second], [], tables, config).kept;
  expect(kept).toHaveLength(1);
  expect(kept[0]?.definition.columns).toEqual(columns);
});
