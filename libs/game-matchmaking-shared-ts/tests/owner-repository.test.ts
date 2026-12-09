import { expect, test } from 'bun:test';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import {
  lockOwner,
  lockOwners,
} from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import { matchmakingOwners } from '@pkgs/matchmaking-sql-shared-ts/tables';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

function recordingTx(db: Awaited<ReturnType<typeof openConformanceDb>>): {
  readonly tx: SqlTx;
  readonly statements: string[];
} {
  const statements: string[] = [];
  return {
    statements,
    tx: {
      query: (query) => {
        statements.push(query.sql.trim());
        return db.query(query);
      },
      run: (query) => {
        statements.push(query.sql.trim());
        return db.run(query);
      },
    },
  };
}

test('ensuring an existing owner reads its state without inserting or updating the row', async () => {
  const db = await openConformanceDb([matchmakingOwners]);
  try {
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${'alice'}, ${'search-1'}, ${false})`);
    const { tx, statements } = recordingTx(db);

    const owner = await lockOwner(tx, 'alice', new Date(1_000).toISOString());

    expect(owner.current_id).toBe('search-1');
    expect(Boolean(owner.available)).toBe(false);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toStartWith('SELECT current_id, available');
    expect(statements[0]).not.toContain('INSERT');
    expect(statements[0]).not.toContain('DO UPDATE');
  } finally {
    await db.disconnect();
  }
});

test('ensuring a missing owner inserts a default available row', async () => {
  const db = await openConformanceDb([matchmakingOwners]);
  try {
    const { tx, statements } = recordingTx(db);

    const owner = await lockOwner(tx, 'carol', new Date(1_000).toISOString());

    expect(owner.current_id).toBeNull();
    expect(Boolean(owner.available)).toBe(true);
    expect(
      statements.some((text) => text.includes('INSERT INTO matchmaking_owners'))
    ).toBe(true);
  } finally {
    await db.disconnect();
  }
});

test('lockOwners checks existing owners in one batched read without speculative inserts', async () => {
  const db = await openConformanceDb([matchmakingOwners]);
  try {
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${'alice'}, ${null}, ${false}), (${'bob'}, ${null}, ${false})`);
    const { tx, statements } = recordingTx(db);

    await lockOwners(tx, ['bob', 'alice'], new Date(1_000).toISOString());

    expect(statements).toHaveLength(1);
    expect(statements[0]).toStartWith('SELECT id FROM matchmaking_owners');
    expect(
      statements.some((text) => text.includes('INSERT INTO matchmaking_owners'))
    ).toBe(false);
  } finally {
    await db.disconnect();
  }
});
