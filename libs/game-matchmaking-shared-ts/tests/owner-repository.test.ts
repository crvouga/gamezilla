import { expect, test } from 'bun:test';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { lockOwner } from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import { matchmakingOwners } from '@pkgs/matchmaking-sql-shared-ts/tables';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

test('ensuring an existing owner reads its state without updating the row', async () => {
  const db = await openConformanceDb([matchmakingOwners]);
  try {
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${'alice'}, ${'search-1'}, ${false})`);
    const statements: string[] = [];
    const tx: SqlTx = {
      query: (query) => {
        statements.push(query.sql.trim());
        return db.query(query);
      },
      run: (query) => {
        statements.push(query.sql.trim());
        return db.run(query);
      },
    };

    const owner = await lockOwner(tx, 'alice', new Date(1_000).toISOString());

    expect(owner.current_id).toBe('search-1');
    expect(Boolean(owner.available)).toBe(false);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toStartWith('SELECT current_id, available');
    expect(statements.some((s) => s.includes('INSERT'))).toBe(false);
    expect(statements.some((s) => s.includes('DO UPDATE'))).toBe(false);

    const created = await lockOwner(tx, 'bob', new Date(1_000).toISOString());
    expect(created.current_id).toBeNull();
    expect(Boolean(created.available)).toBe(true);
    expect(statements).toHaveLength(3);
    expect(statements[1]).toStartWith('SELECT current_id, available');
    expect(statements[2]).toContain('ON CONFLICT (id) DO NOTHING');
    expect(statements[2]).not.toContain('DO UPDATE');
  } finally {
    await db.disconnect();
  }
});
