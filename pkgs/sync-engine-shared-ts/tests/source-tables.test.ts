import { describe, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { selectSourceTables } from '@pkgs/sync-engine-shared-ts/classify';

describe('selectSourceTables', () => {
  test('reads a plain table', () => {
    expect(selectSourceTables(sql`SELECT COUNT(*) FROM notes`)).toEqual([
      'notes',
    ]);
  });

  test('includes every joined table', () => {
    expect(
      selectSourceTables(
        sql`SELECT g.id FROM games g JOIN users u ON u.id = g.white_id LEFT JOIN ratings r ON r.owner = u.id`
      )
    ).toEqual(['games', 'ratings', 'users']);
  });

  test('excludes common table expression names but keeps their sources', () => {
    expect(
      selectSourceTables(
        sql`WITH mine AS (SELECT id FROM games WHERE deleted_at IS NULL) SELECT COUNT(*) FROM mine`
      )
    ).toEqual(['games']);
  });

  test('finds tables in WHERE, SELECT-list and FROM subqueries', () => {
    expect(
      selectSourceTables(
        sql`SELECT (SELECT COUNT(*) FROM tags) AS n FROM (SELECT id FROM notes) AS sub WHERE sub.id IN (SELECT note_id FROM pins)`
      )
    ).toEqual(['notes', 'pins', 'tags']);
  });

  test('finds tables behind EXISTS and across UNION', () => {
    expect(
      selectSourceTables(
        sql`SELECT id FROM a WHERE EXISTS (SELECT 1 FROM b WHERE b.id = a.id) UNION ALL SELECT id FROM c`
      )
    ).toEqual(['a', 'b', 'c']);
  });

  test('strips the schema qualifier', () => {
    expect(selectSourceTables(sql`SELECT * FROM public.notes`)).toEqual([
      'notes',
    ]);
  });

  test('cannot infer sources for statements that are not selects', () => {
    expect(
      selectSourceTables(sql`INSERT INTO notes (id) VALUES (${'a'})`)
    ).toBeNull();
    expect(selectSourceTables(sql`UPDATE notes SET body = ${'b'}`)).toBeNull();
    expect(selectSourceTables(sql`THIS IS NOT SQL`)).toBeNull();
  });
});
