import { expect, test } from 'bun:test';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { profileFinishedMatchesSql } from '@libs/game-matchmaking-shared-ts/profile-finished-matches';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import sql from '@pkgs/sql-root-shared-ts/sql';

test('profile history includes every occupied seat, orders by start with stable ties, and excludes watched, unfinished, aborted and deleted games', async () => {
  const db = await openConformanceDb(MULTIPLAYER_TABLES);
  try {
    await db.run(sql`INSERT INTO chess_multiplayer_games
      (id, created_at, white_id, black_id, red_id, blue_id, outcome, deleted_at)
      VALUES
      ('white-win', '2026-10-21', 'me', 'b', NULL, NULL, 'white', NULL),
      ('black-draw', '2026-10-22', 'a', 'me', NULL, NULL, 'draw', NULL),
      ('red-win', '2026-10-23', 'a', 'b', 'me', 'd', 'red', NULL),
      ('blue-loss', '2026-10-23', 'a', 'b', 'c', 'me', 'black', NULL),
      ('watched', '2026-10-24', 'a', 'b', 'c', 'd', 'red', NULL),
      ('aborted', '2026-10-25', 'me', 'b', NULL, NULL, 'aborted', NULL),
      ('unfinished', '2026-10-26', 'me', 'b', NULL, NULL, 'ongoing', NULL),
      ('removed', '2026-10-27', 'me', 'b', NULL, NULL, 'white', '2026-10-28')`);
    const mine = await db.query(profileFinishedMatchesSql('me'));
    expect(mine.map((row) => row.id)).toEqual([
      'blue-loss',
      'red-win',
      'black-draw',
      'white-win',
    ]);
    expect(await db.query(profileFinishedMatchesSql('new-player'))).toEqual([]);
  } finally {
    await db.disconnect();
  }
});
