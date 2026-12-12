import { describe, expect, test } from 'bun:test';
import { APP_QUERIES } from '@libs/runtime-shared-ts/app-queries';
import {
  type ClassifiedStatement,
  classify,
} from '@pkgs/sync-engine-shared-ts/classify';
import { extractWorkload } from '@pkgs/sync-engine-shared-ts/extract-workload';

function entitySyncViolations(
  queryName: string,
  index: number,
  classified: ClassifiedStatement
): readonly string[] {
  const at = `${queryName}[${String(index)}]`;
  if (classified.kind !== 'read') {
    return [`${at}: expected read, got ${classified.kind}`];
  }
  const violations: string[] = [];
  if (classified.hasDeletedAtPredicate) {
    violations.push(`${at}: filters on deleted_at (tombstones must sync)`);
  }
  if (classified.hasLimit) {
    violations.push(`${at}: includes inline LIMIT`);
  }
  if (!classified.hasOrderBy) {
    violations.push(
      `${at}: no total ORDER BY, so a hard limit is not the same row set on both engines`
    );
  }
  return violations;
}

describe('APP_QUERIES entity sync rules', () => {
  test('no registered entity defineQuery filters on deleted_at or uses inline LIMIT', async () => {
    const manifest = await extractWorkload(APP_QUERIES);
    expect(manifest.queries.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const query of manifest.queries) {
      for (const statement of query.statements) {
        const text = statement.text ?? statement.sql;
        violations.push(
          ...entitySyncViolations(
            query.name,
            statement.index,
            classify({ text })
          )
        );
      }
    }

    expect(violations).toEqual([]);
  });
});
