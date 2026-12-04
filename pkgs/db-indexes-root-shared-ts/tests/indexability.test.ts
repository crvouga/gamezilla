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
});
