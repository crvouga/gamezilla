import { expect, test } from 'bun:test';
import { PUZZLE_CATALOGUE_SUB } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-sub';
import { loadCataloguePart } from '@libs/game-puzzle-server-ts/catalogue-load-batch';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import { PILE_GAMES, PILE_OFFER, pileCsv } from './pile-catalogue-game';

async function database() {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([...GAME_PUZZLE_SUB.tables, ...PUZZLE_CATALOGUE_SUB.tables]),
    {
      ownership: 'declared-only',
    }
  );
  let id = 0;
  const wrapped = wrapMutationDb(db, {
    actorId: 'manager',
    deviceId: 'device',
    accountId: 'manager',
    isAnon: false,
    now: () => new Date('2026-10-14T12:00:00Z'),
    createId: () => `id-${++id}`,
  });
  const load = (csv: string) =>
    loadCataloguePart(wrapped.tx, {
      games: PILE_GAMES,
      offer: PILE_OFFER,
      csv,
    });
  return { db, tx: wrapped.tx, load };
}

test('refreshes a puzzle by id and skips duplicate positions and broken records', async () => {
  const { db, tx, load } = await database();
  try {
    expect(await load(pileCsv('one,pile:7:black,take1,1200,'))).toMatchObject({
      inserted: 1,
      updated: 0,
    });
    expect(await load(pileCsv('one,pile:7:black,take1,1300,'))).toMatchObject({
      inserted: 0,
      updated: 1,
    });
    expect(
      await load(pileCsv('another,pile:7:black,take1,1400,'))
    ).toMatchObject({ duplicates: 1 });
    expect(
      await load(pileCsv('broken,pile:5:black,take1 bad,1400,'))
    ).toMatchObject({ rejected: 1 });
    expect(
      await load(pileCsv('stranger,chess:5:black,take1,1400,'))
    ).toMatchObject({ rejected: 1 });
    expect(
      await db.query(
        sql<{
          id: string;
          rating: number;
        }>`SELECT id, rating FROM chess_puzzles`
      )
    ).toEqual([{ id: 'pile/one', rating: 1300 }]);
    await tx.run(
      sql`UPDATE chess_puzzles SET deleted_at = ${'2026-10-14T13:00:00Z'} WHERE id = 'pile/one'`
    );
    expect(await load(pileCsv('one,pile:7:black,take1,1500,'))).toMatchObject({
      duplicates: 1,
      updated: 0,
    });
  } finally {
    await db.disconnect();
  }
});

test('a part that is not the game file never partially applies', async () => {
  const { db, load } = await database();
  try {
    await expect(
      load(`${pileCsv('one,pile:7:black,take1,1200,')}bad,column,count`)
    ).rejects.toThrow();
    await expect(load('Other,Header\nx,y\n')).rejects.toThrow(
      'Choose a pile file CSV with its original header.'
    );
    expect(
      await db.query(sql<{ id: string }>`SELECT id FROM chess_puzzles`)
    ).toEqual([]);
  } finally {
    await db.disconnect();
  }
});

test('a puzzle is stored through the catalogue exactly as the game read it', async () => {
  const { db, load } = await database();
  try {
    await load(
      pileCsv('ab12,pile:7:black,take1 take2,1500,https://pile.example/7')
    );
    expect(
      await db.query(sql<Record<string, unknown>>`
        SELECT id, fen, moves, rating, themes, game_url, opening_tags
        FROM chess_puzzles
      `)
    ).toEqual([
      {
        id: 'pile/ab12',
        fen: 'pile:7:black',
        moves: 'take1 take2',
        rating: 1500,
        themes: '["endgame"]',
        game_url: 'https://pile.example/7',
        opening_tags: '[]',
      },
    ]);
  } finally {
    await db.disconnect();
  }
});
