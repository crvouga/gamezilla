import { describe, expect, test } from 'bun:test';
import { APP_QUERIES } from '@libs/runtime-shared-ts/app-queries';
import { classify } from '@pkgs/sync-engine-shared-ts/classify';
import { extractWorkload } from '@pkgs/sync-engine-shared-ts/extract-workload';

describe('APP_QUERIES entity sync rules', () => {
  test('no registered entity defineQuery filters on deleted_at or uses inline LIMIT', async () => {
    const manifest = await extractWorkload(APP_QUERIES);
    expect(manifest.queries.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const query of manifest.queries) {
      for (const statement of query.statements) {
        const text = statement.text ?? statement.sql;
        const classified = classify({ text });
        if (classified.kind !== 'read') {
          violations.push(
            `${query.name}[${String(statement.index)}]: expected read, got ${classified.kind}`
          );
          continue;
        }
        if (classified.hasDeletedAtPredicate) {
          violations.push(
            `${query.name}[${String(statement.index)}]: filters on deleted_at (tombstones must sync)`
          );
        }
        if (classified.hasLimit) {
          violations.push(
            `${query.name}[${String(statement.index)}]: includes inline LIMIT`
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
