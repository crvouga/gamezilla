import {
  admitCataloguePuzzle,
  insertNewCatalogueRows,
  upsertCatalogueRows,
} from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import {
  inPuzzleNamespace,
  puzzleOwnerKey,
} from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { accountIdOf, actorLocalSql } from '@libs/harness-ts/identity';
import { writeServerFixture } from '@libs/harness-ts/write-server-fixture';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import {
  mapSqlPerTable,
  runSqlChunks,
} from '@pkgs/sql-root-shared-ts/sql-batches';
import type { PuzzleRecord } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { HarnessGame, TurnHarnessGame } from './harness-game';
import { turnHarnessGameOf } from './harness-game-of';
import { knownPuzzle, knownPuzzlesOf } from './puzzle-moves';

export type PoolPuzzle = { readonly id: string } & Partial<
  Pick<PuzzleRecord, 'rating' | 'popularity' | 'plays' | 'themes'>
>;

export function puzzleNamespaceOfGame(game: HarnessGame): string {
  const puzzles = game.shared.registration.capabilities.puzzles;
  if (puzzles === undefined) throw new Error(`${game.label} offers no puzzles`);
  return puzzles.namespace;
}

export const writeKnownPuzzlePool = scenarioAction({
  name: 'writeKnownPuzzlePool',
  act: async (s, gameId: string, pool: readonly PoolPuzzle[]) => {
    const game = turnHarnessGameOf(s, gameId);
    const rows = catalogueRows(
      game,
      pool.map(({ id, ...described }) => ({
        ...knownPuzzle(game, id).record,
        ...described,
      }))
    );
    const kept = new Set(rows.map((row) => row.id));
    const at = new Date(s.harness.clock.now()).toISOString();
    await writeServerFixture(s, GAME_PUZZLE_SUB.topicMap, async (db) => {
      await upsertCatalogueRows(db, rows);
      const fixtureIds = knownPuzzlesOf(game).map(
        (fixture) => fixture.record.id
      );
      const keepIds = fixtureIds.filter((id) => kept.has(id));
      const dropIds = fixtureIds.filter((id) => !kept.has(id));
      await runSqlChunks(keepIds, 200, async (chunk) => {
        await db.run(sql`
          UPDATE chess_puzzles
          SET deleted_at = NULL, updated_at = ${at}
          WHERE id IN (${join(chunk)})
        `);
      });
      await runSqlChunks(dropIds, 200, async (chunk) => {
        await db.run(sql`
          UPDATE chess_puzzles
          SET deleted_at = ${at}, updated_at = ${at}
          WHERE id IN (${join(chunk)})
        `);
      });
    });
  },
});

function catalogueRows(
  game: TurnHarnessGame,
  records: readonly PuzzleRecord[]
) {
  const turnGames = createTurnGames([game.shared.turnGame]);
  return records.map((record) => {
    const admission = admitCataloguePuzzle(turnGames, {
      record,
      source: { url: null, tags: [] },
    });
    if (!admission.ok) throw new Error(admission.detail);
    return admission.row;
  });
}

export const stockKnownPuzzle = scenarioAction({
  name: 'stockKnownPuzzle',
  act: async (s, gameId: string, puzzleId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const { record } = knownPuzzle(game, puzzleId);
    const rows = catalogueRows(game, [record]);
    const at = new Date(s.harness.clock.now()).toISOString();
    await writeServerFixture(s, GAME_PUZZLE_SUB.topicMap, (db) =>
      db.transaction(async (tx) => {
        await insertNewCatalogueRows(tx, rows, at);
        await tx.run(sql`
          UPDATE chess_puzzles SET rating = ${record.rating}, deleted_at = NULL, updated_at = ${at}
          WHERE id = ${puzzleId} AND (deleted_at IS NOT NULL OR rating <> ${record.rating})
        `);
      })
    );
  },
});

export const stockMorePuzzles = scenarioAction({
  name: 'stockMorePuzzles',
  act: async (s, gameId: string, count: number) => {
    const game = turnHarnessGameOf(s, gameId);
    const more = game.fixtures.morePuzzles ?? [];
    if (more.length < count)
      throw new Error(
        `${game.label} names ${String(more.length)} more puzzles, not ${String(count)} (fixtures.morePuzzles)`
      );
    const rows = catalogueRows(
      game,
      more.slice(0, count).map((fixture) => fixture.record)
    );
    await writeServerFixture(s, GAME_PUZZLE_SUB.topicMap, (db) =>
      upsertCatalogueRows(db, rows)
    );
  },
});

export async function countDevicePuzzles(
  s: ProductHarness,
  actorId: string,
  namespace: string
): Promise<number> {
  const db = actorLocalSql(s, actorId);
  if (db === null) return 0;
  const rows = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM chess_puzzles WHERE deleted_at IS NULL
  `);
  return rows.filter((row) => inPuzzleNamespace(row.id, namespace)).length;
}

export async function readCataloguePuzzle(
  s: ProductHarness,
  puzzleId: string
): Promise<{ rating: number; themes: readonly string[] } | null> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly rating: number;
    readonly themes: string;
  }>`
    SELECT rating, themes FROM chess_puzzles
    WHERE id = ${puzzleId} AND deleted_at IS NULL
  `);
  const row = rows[0];
  if (row === undefined) return null;
  const themes: unknown =
    typeof row.themes === 'string' ? JSON.parse(row.themes) : row.themes;
  return {
    rating: Number(row.rating),
    themes: Array.isArray(themes) ? themes.map(String) : [],
  };
}

export type SeededPuzzleRating = {
  readonly rating: number;
  readonly ratingDeviation: number;
  readonly volatilityMicros: number;
};

export const seedPuzzleRating = scenarioAction({
  name: 'seedPuzzleRating',
  act: async (
    s,
    actorId: string,
    gameId: string,
    state: SeededPuzzleRating
  ) => {
    const owner = await accountIdOf(s, actorId);
    if (owner === null) throw new Error(`${actorId} is not signed in`);
    const device = actorLocalSql(s, actorId);
    if (device === null) throw new Error(`${actorId} has no device database`);
    const id = puzzleOwnerKey(
      puzzleNamespaceOfGame(turnHarnessGameOf(s, gameId)),
      owner
    );
    const at = new Date(s.harness.clock.now()).toISOString();
    await mapSqlPerTable(
      [device, s.harness.serverSql.sqlClient],
      async (db) => {
        await db.run(sql`
        INSERT INTO chess_puzzle_profiles (
          id, owner_id, rating, rating_deviation, volatility_micros,
          last_interaction_at, created_at, updated_at, deleted_at
        ) VALUES (
          ${id}, ${owner}, ${state.rating}, ${state.ratingDeviation},
          ${state.volatilityMicros}, ${at}, ${at}, ${at}, NULL
        )
      `);
      }
    );
  },
});

export const PUZZLE_POOL_ACTIONS = [
  writeKnownPuzzlePool,
  stockMorePuzzles,
  stockKnownPuzzle,
  seedPuzzleRating,
];
