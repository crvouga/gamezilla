import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import {
  analyzeIndexability,
  assertIndexableWorkload,
} from '@pkgs/db-indexes-root-shared-ts/indexability';
import { pkSchemaIndexes } from '@pkgs/db-indexes-root-shared-ts/schema-coverage';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

function stmt(sql: string) {
  return {
    index: 0,
    sql,
    fingerprint: fingerprintSql(sql),
    weight: 1,
  };
}

function single(
  name: string,
  sql: string,
  hydrates: readonly string[]
): WorkloadManifest {
  return {
    version: 1,
    queries: [{ name, hydrates: [...hydrates], statements: [stmt(sql)] }],
  };
}

function equalityIndexable(): void {
  assertProperty(
    'equality indexable',
    fc.property(
      fc.constantFrom('notes', 'users', 'spaces', 'friends_requests'),
      fc.constantFrom('user_id', 'owner_id', 'from_user_id', 'host_id'),
      (table, col) => {
        const report = analyzeIndexability({
          manifest: single(
            `q_${table}`,
            `SELECT id FROM ${table} WHERE ${col} = ?`,
            [table]
          ),
          schemaIndexes: pkSchemaIndexes([table]),
          catalogTables: new Set(),
        });
        expect(report.gaps).toEqual([]);
      }
    ),
    { numRuns: 40 }
  );
}

function unfilteredSelectGaps(): void {
  assertProperty(
    'empty key gap',
    fc.property(
      fc.constantFrom('spaces', 'notes', 'friends_requests'),
      (table) => {
        const report = analyzeIndexability({
          manifest: single('dump', `SELECT id FROM ${table}`, [table]),
          schemaIndexes: pkSchemaIndexes([table]),
          catalogTables: new Set(),
        });
        expect(report.gaps.length).toBeGreaterThan(0);
        expect(present(report.gaps[0], 'report.gaps[0]').reason).toBe(
          'empty_key'
        );
      }
    ),
    { numRuns: 20 }
  );
}

function uniqueLeftmostPrefixCovers(): void {
  const report = analyzeIndexability({
    manifest: single(
      'blocks',
      'SELECT id FROM friends_blocks WHERE blocker_id = ?',
      ['friends_blocks']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['friends_blocks']),
      { table: 'friends_blocks', columns: ['blocker_id', 'blocked_id'] },
    ],
    catalogTables: new Set(),
  });
  expect(report.gaps).toEqual([]);
}

function throwTextOf(
  args: Parameters<typeof assertIndexableWorkload>[0]
): string {
  try {
    assertIndexableWorkload(args);
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

function throwTextDeterministic(): void {
  assertProperty(
    'throw stable',
    fc.property(fc.constantFrom('spaces', 'notes'), (table) => {
      const args = {
        manifest: single('bad', `SELECT id FROM ${table}`, [table]),
        schemaIndexes: pkSchemaIndexes([table]),
        catalogTables: new Set<string>(),
      };
      const a = throwTextOf(args);
      const b = throwTextOf(args);
      expect(a.length).toBeGreaterThan(0);
      expect(a).toBe(b);
    }),
    { numRuns: 20 }
  );
}

function sqlAntiPatternsBlocked(): void {
  const crossOr = analyzeIndexability({
    manifest: single(
      'cross_or',
      'SELECT id FROM friends WHERE user_low = ? OR user_high = ?',
      ['friends']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['friends']),
      { table: 'friends', columns: ['user_low'] },
      { table: 'friends', columns: ['user_high'] },
    ],
    catalogTables: new Set(),
  });
  expect(crossOr.gaps.map((g) => g.reason)).toContain('cross_column_or');

  const swappedOr = analyzeIndexability({
    manifest: single(
      'swapped_or',
      'SELECT id FROM friends WHERE (user_low = ? AND user_high = ?) OR (user_high = ? AND user_low = ?)',
      ['friends']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['friends']),
      { table: 'friends', columns: ['user_low', 'user_high'] },
    ],
    catalogTables: new Set(),
  });
  expect(swappedOr.gaps.map((g) => g.reason)).toContain('cross_column_or');

  const lowerFn = analyzeIndexability({
    manifest: single(
      'lower_fn',
      'SELECT id FROM users WHERE LOWER(email) = ?',
      ['users']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['users']),
      { table: 'users', columns: ['email'] },
    ],
    catalogTables: new Set(),
  });
  expect(lowerFn.gaps.map((g) => g.reason)).toContain('non_sargable_function');

  const correlated = analyzeIndexability({
    manifest: single(
      'correlated',
      'SELECT u.id, (SELECT COUNT(*) FROM notes n WHERE n.owner_id = u.id) AS total FROM users u WHERE u.email = ?',
      ['users']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['users', 'notes']),
      { table: 'users', columns: ['email'] },
      { table: 'notes', columns: ['owner_id'] },
    ],
    catalogTables: new Set(),
  });
  expect(correlated.gaps.map((g) => g.reason)).toContain(
    'correlated_select_subquery'
  );
}

function safeOrPatternsAllowed(): void {
  const sameColumn = analyzeIndexability({
    manifest: single(
      'same_col',
      'SELECT id FROM notes WHERE owner_id = ? AND (expires_at IS NULL OR expires_at >= ?)',
      ['notes']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['notes']),
      { table: 'notes', columns: ['owner_id'] },
    ],
    catalogTables: new Set(),
  });
  expect(sameColumn.gaps).toEqual([]);

  const keyset = analyzeIndexability({
    manifest: single(
      'keyset',
      'SELECT id FROM notes WHERE owner_id = ? AND (updated_at < ? OR (updated_at = ? AND id < ?))',
      ['notes']
    ),
    schemaIndexes: [
      ...pkSchemaIndexes(['notes']),
      { table: 'notes', columns: ['owner_id', 'updated_at'] },
    ],
    catalogTables: new Set(),
  });
  expect(keyset.gaps).toEqual([]);
}

describe('indexability PBT', () => {
  test('WHERE col = ? is always gap-free', equalityIndexable);
  test('unfiltered SELECT on non-catalog always gaps', unfilteredSelectGaps);
  test(
    'unique leftmost prefix covers without candidate',
    uniqueLeftmostPrefixCovers
  );
  test(
    'assertIndexableWorkload throw text is deterministic',
    throwTextDeterministic
  );
  test(
    'cross-column OR, LOWER/UPPER predicates, and SELECT subqueries are rejected',
    sqlAntiPatternsBlocked
  );
  test(
    'same-column OR and keyset pagination OR remain allowed',
    safeOrPatternsAllowed
  );
});
