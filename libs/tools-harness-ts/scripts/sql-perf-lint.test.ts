import { expect, test } from 'bun:test';
import { sqlPerfViolations } from './sql-perf-lint';

test('sql-perf-lint flags await SQL .query and .run inside loops in src/', () => {
  const violations = sqlPerfViolations([
    {
      path: 'libs/example-shared-ts/src/n-plus-one.ts',
      text: `
        export async function load(tx: any, ids: string[]) {
          for (const id of ids) {
            await tx.run(sql\`UPDATE items SET seen = 1 WHERE id = \${id}\`);
          }
        }
      `,
    },
  ]);
  expect(violations).toHaveLength(1);
  expect(violations[0]).toContain('N+1');
});

test('sql-perf-lint allows batched chunk helpers and ignores nested arrow callbacks', () => {
  const violations = sqlPerfViolations([
    {
      path: 'libs/example-shared-ts/src/batched.ts',
      text: `
        export async function load(tx: any, ids: string[]) {
          await runSqlChunks(ids, 100, async (chunk) => {
            await tx.run(sql\`UPDATE items SET seen = 1 WHERE id IN (\${join(chunk)})\`);
          });
        }
      `,
    },
  ]);
  expect(violations).toEqual([]);
});

test('sql-perf-lint flags LOWER/UPPER, SELECT-list subqueries, and >3-branch constant UNION ALL', () => {
  const violations = sqlPerfViolations([
    {
      path: 'libs/example-shared-ts/src/bad-sql.ts',
      text: `
        const a = sql\`SELECT id FROM users WHERE LOWER(email) = \${email}\`;
        const b = sql\`SELECT u.id, (SELECT COUNT(*) FROM notes n WHERE n.owner_id = u.id) AS c FROM users u\`;
        const c = sql\`SELECT 'a' AS k UNION ALL SELECT 'b' UNION ALL SELECT 'c' UNION ALL SELECT 'd'\`;
      `,
    },
  ]);
  expect(violations).toHaveLength(3);
  expect(violations[0]).toContain('LOWER()/UPPER()');
  expect(violations[1]).toContain('scalar subquery inside SELECT list');
  expect(violations[2]).toContain('UNION ALL');
});

test('sql-perf-lint allows CTEs, WHERE subqueries, INSERT VALUES subqueries, and FROM-less SELECT EXISTS', () => {
  const violations = sqlPerfViolations([
    {
      path: 'libs/example-shared-ts/src/good-sql.ts',
      text: `
        const a = sql\`
          WITH counts AS (SELECT owner_id, COUNT(*) AS c FROM notes GROUP BY owner_id)
          SELECT u.id, COALESCE(c.c, 0) AS total
          FROM users u
          LEFT JOIN counts c ON c.owner_id = u.id
          WHERE u.id IN (SELECT id FROM active_users)
        \`;
        const b = sql\`
          INSERT INTO log (rowid, id) VALUES ((SELECT COALESCE(MAX(rowid), 0) + 1 FROM log), \${id})
        \`;
        const c = sql\`
          SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'obs_read') AS present
        \`;
        const d = sql\`
          INSERT INTO sub (id) SELECT \${id} WHERE NOT EXISTS (SELECT 1 FROM closed WHERE id = \${id})
        \`;
      `,
    },
  ]);
  expect(violations).toEqual([]);
});
