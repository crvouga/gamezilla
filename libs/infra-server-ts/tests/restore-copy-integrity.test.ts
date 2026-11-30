import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { copyIntegrityProblems } from '@libs/infra-server-ts/restore-copy-integrity';

/** Run the real aggregate queries over isolated literal SQL fixtures. */
async function checkCopy(input: {
  readonly positionOwner: string;
  readonly positionDeleted: string | null;
  readonly accountDeleted: string | null;
}) {
  const db = new Database(':memory:');
  try {
    return await copyIntegrityProblems(async (query) => {
      return db
        .query<{ violations: string }, [string, string | null, string | null]>(`
        WITH puzzle_content_attempts(id, owner_id, current_position_id, deleted_at) AS (
          VALUES ('attempt-1', 'bob', 'position-1', NULL)
        ), puzzle_content_positions(id, attempt_id, owner_id, deleted_at) AS (
          VALUES ('position-1', 'attempt-1', ?, ?)
        ), profile_deletion_receipts(owner_id, deleted_at) AS (
          VALUES ('alice', NULL)
        ), auth_users(id, deleted_at) AS (
          VALUES ('alice', ?), ('bob', NULL)
        ) ${query}
      `)
        .all(input.positionOwner, input.positionDeleted, input.accountDeleted);
    });
  } finally {
    db.close();
  }
}

test('an owned saved continuation and withdrawn deleted account pass', async () => {
  expect(
    await checkCopy({
      positionOwner: 'bob',
      positionDeleted: null,
      accountDeleted: '2026-11-29',
    })
  ).toEqual([]);
});

test('a position owned by someone else cannot stand in for saved progress', async () => {
  expect(
    await checkCopy({
      positionOwner: 'alice',
      positionDeleted: null,
      accountDeleted: '2026-11-29',
    })
  ).toEqual(['active saved attempts without their owned current position: 1']);
});

test('a withdrawn position cannot make an active attempt recoverable', async () => {
  expect(
    await checkCopy({
      positionOwner: 'bob',
      positionDeleted: '2026-11-29',
      accountDeleted: '2026-11-29',
    })
  ).toEqual(['active saved attempts without their owned current position: 1']);
});

test('a confirmed deletion cannot coexist with a usable account in the copy', async () => {
  expect(
    await checkCopy({
      positionOwner: 'bob',
      positionDeleted: null,
      accountDeleted: null,
    })
  ).toEqual(['confirmed deletions with a usable account in the backup: 1']);
});
