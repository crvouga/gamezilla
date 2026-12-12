import { expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { classify, sqlTextForAst } from '@pkgs/sync-engine-shared-ts/classify';

test('bound page limits remain read statements in both supported dialects', () => {
  // regression: bound-page-limit-not-classified-as-read
  const first = sql`SELECT * FROM puzzle_content_attempts WHERE owner_id = ${'alice'} ORDER BY activity_order DESC, updated_at DESC, id DESC LIMIT ${32} OFFSET ${0}`;
  const later = sql`SELECT * FROM puzzle_content_attempts WHERE owner_id = ${'bob'} ORDER BY activity_order DESC, updated_at DESC, id DESC LIMIT ${16} OFFSET ${64}`;
  expect(sqlTextForAst(first)).toBe(sqlTextForAst(later));
  for (const dialect of ['postgresql', 'sqlite'] as const)
    expect(classify(first, dialect)).toEqual({
      kind: 'read',
      tables: ['puzzle_content_attempts'],
      selectsStar: true,
      hasDeletedAtColumn: true,
      hasDeletedAtPredicate: false,
      hasLimit: true,
      hasOrderBy: true,
    });
});

test('a trailing union order is the order of the combined read', () => {
  const unordered = sql`SELECT id, deleted_at FROM a UNION SELECT id, deleted_at FROM b`;
  const ordered = sql`SELECT id, deleted_at FROM a UNION SELECT id, deleted_at FROM b ORDER BY id`;
  const plain = classify(unordered);
  const combined = classify(ordered);
  expect(plain.kind).toBe('read');
  expect(combined.kind).toBe('read');
  if (plain.kind !== 'read' || combined.kind !== 'read') return;
  expect(plain.hasOrderBy).toBe(false);
  expect(combined.hasOrderBy).toBe(true);
});

test('an order on the first union arm does not order the combined read', () => {
  const firstOnly = sql`SELECT id, deleted_at FROM a ORDER BY id UNION SELECT id, deleted_at FROM b`;
  const classified = classify(firstOnly);
  expect(classified.kind).toBe('read');
  if (classified.kind !== 'read') return;
  expect(classified.hasOrderBy).toBe(false);
});
