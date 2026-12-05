import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import type { PuzzleRecord } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { puzzleNamespaceOf } from './puzzle-namespace';

export type CataloguePuzzle = {
  readonly record: PuzzleRecord;
  readonly source: {
    readonly url: string | null;
    readonly tags: readonly string[];
  };
};

const admitted: unique symbol = Symbol('admitted');

export type CatalogueRow = {
  readonly id: string;
  readonly fen: string;
  readonly moves: string;
  readonly rating: number;
  readonly rating_deviation: number;
  readonly popularity: number;
  readonly nb_plays: number;
  readonly themes: string;
  readonly game_url: string | null;
  readonly opening_tags: string;
  readonly position_key: string;
  readonly [admitted]: true;
};

export type CatalogueAdmission =
  | { readonly ok: true; readonly row: CatalogueRow }
  | {
      readonly ok: false;
      readonly reason: 'namespace' | 'position' | 'content';
      readonly detail: string;
    };

export function admitCataloguePuzzle(
  games: TurnGames,
  puzzle: CataloguePuzzle
): CatalogueAdmission {
  const { record } = puzzle;
  const namespace = puzzleNamespaceOf(record.id);
  const game = games.games.find(
    (registered) => registered.capabilities.puzzles?.namespace === namespace
  );
  const puzzles = game?.capabilities.puzzles;
  if (game === undefined || puzzles === undefined)
    return {
      ok: false,
      reason: 'namespace',
      detail: `${record.id}: no registered game offers puzzles in namespace "${namespace}"`,
    };
  if (!game.rules.recognizes(record.position))
    return {
      ok: false,
      reason: 'position',
      detail: `${record.id}: ${game.rules.id} does not recognise the position`,
    };
  const verdict = puzzles.content.validate(record);
  if (!verdict.ok)
    return {
      ok: false,
      reason: 'content',
      detail: `${record.id}: ${verdict.reason}: ${verdict.detail}`,
    };
  const row = {
    [admitted]: true,
    id: record.id,
    fen: record.position,
    moves: record.line.join(' '),
    rating: record.rating,
    rating_deviation: record.ratingDeviation,
    popularity: record.popularity,
    nb_plays: record.plays,
    themes: JSON.stringify(record.themes),
    game_url: puzzle.source.url,
    opening_tags: JSON.stringify(puzzle.source.tags),
    position_key:
      puzzles.content.positionKey?.(record) ??
      `${record.position} ${record.line.join(' ')}`,
  } satisfies CatalogueRow;
  Object.defineProperty(row, admitted, { enumerable: false });
  return { ok: true, row };
}

function values(rows: readonly CatalogueRow[]) {
  return rows.map((row) => [
    row.id,
    row.fen,
    row.moves,
    row.rating,
    row.rating_deviation,
    row.popularity,
    row.nb_plays,
    row.themes,
    row.game_url,
    row.opening_tags,
    row.position_key,
  ]);
}

export async function upsertCatalogueRows(
  tx: Pick<SqlTx, 'run'>,
  rows: readonly CatalogueRow[]
): Promise<void> {
  if (rows.length === 0) return;
  await tx.run(sql`
    INSERT INTO chess_puzzles (id, fen, moves, rating, rating_deviation, popularity,
      nb_plays, themes, game_url, opening_tags, position_key)
    VALUES ${bulk(values(rows))}
    ON CONFLICT (id) DO UPDATE SET fen = excluded.fen, moves = excluded.moves,
      rating = excluded.rating, rating_deviation = excluded.rating_deviation,
      popularity = excluded.popularity, nb_plays = excluded.nb_plays, themes = excluded.themes,
      game_url = excluded.game_url, opening_tags = excluded.opening_tags, position_key = excluded.position_key
  `);
}

export async function insertNewCatalogueRows(
  tx: Pick<SqlTx, 'run'>,
  rows: readonly CatalogueRow[],
  at: string
): Promise<number> {
  if (rows.length === 0) return 0;
  const result = await tx.run(sql<void>`
    INSERT INTO chess_puzzles (
      id,
      created_at,
      updated_at,
      fen,
      moves,
      rating,
      rating_deviation,
      popularity,
      nb_plays,
      themes,
      game_url,
      opening_tags,
      position_key
    )
    VALUES ${bulk(
      rows.map((row) => {
        const [id, ...rest] = present(values([row])[0], 'values([row])[0]');
        return [id, at, at, ...rest];
      })
    )}
    ON CONFLICT DO NOTHING
  `);
  return result.changes;
}

export function puzzleCatalogueTopic(): Topic {
  return 'system:chess_puzzles';
}

export function puzzleCatalogueChannels(): Topic[] {
  return [puzzleCatalogueTopic()];
}
