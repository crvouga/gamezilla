import { expect, test } from 'bun:test';
import { generateCandidates } from '@pkgs/db-indexes-root-shared-ts/candidates';
import { DEFAULT_CONFIG } from '@pkgs/db-indexes-root-shared-ts/config';
import { pathKeyColumns } from '@pkgs/db-indexes-root-shared-ts/schema-coverage';
import type { AccessPath } from '@pkgs/db-indexes-root-shared-ts/types';

function path(orderBy: readonly string[]): AccessPath {
  return {
    table: 'notes',
    equality: ['user_id'],
    range: [],
    orderBy,
    selectList: ['id'],
    partialPredicate: null,
  };
}

function keyOf(orderBy: readonly string[]): readonly string[] {
  return pathKeyColumns(path(orderBy));
}

test('a primary-key tie-break does not extend the index key', () => {
  expect(keyOf(['id'])).toEqual(['user_id']);
  expect(keyOf(['id'])).toEqual(keyOf([]));
  expect(keyOf(['created_at', 'id'])).toEqual(['user_id', 'created_at']);
});

test('a primary-key tie-break does not create a longer candidate', () => {
  const gen = generateCandidates(
    { ok: true, tables: ['notes'], paths: [path(['id'])] },
    {
      queryName: 'notesByUser',
      statementIndex: 0,
      weight: 1,
      config: DEFAULT_CONFIG,
    }
  );
  expect(
    gen.candidates.map((candidate) =>
      candidate.definition.columns.map((column) => column.name)
    )
  ).toEqual([['user_id']]);
});
