import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { PuzzleValidation } from './puzzle-validation';
import { validatePuzzleFields } from './puzzle-validation';

export const LICHESS_PUZZLE_CSV_COLUMNS = [
  'PuzzleId',
  'FEN',
  'Moves',
  'Rating',
  'RatingDeviation',
  'Popularity',
  'NbPlays',
  'Themes',
  'GameUrl',
  'OpeningTags',
] as const;

function splitWords(raw: unknown): readonly string[] {
  if (typeof raw !== 'string') return [];
  return raw.split(/\s+/).filter((s) => s.length > 0);
}

function stringItems(values: readonly unknown[]): readonly string[] {
  return values.filter((v): v is string => typeof v === 'string');
}

function listCell(raw: unknown): readonly string[] {
  if (Array.isArray(raw)) return stringItems(raw);
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[')) return splitWords(trimmed);
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return splitWords(trimmed);
  }
  return Array.isArray(parsed) ? stringItems(parsed) : [];
}

export function validateLichessPuzzleRow(
  row: Readonly<Record<string, unknown>>
): PuzzleValidation {
  return validatePuzzleFields({
    id: row['PuzzleId'],
    fen: row['FEN'],
    moves: row['Moves'],
    rating: row['Rating'],
    ratingDeviation: row['RatingDeviation'],
    popularity: row['Popularity'],
    plays: row['NbPlays'],
    themes: splitWords(row['Themes']),
    openingTags: splitWords(row['OpeningTags']),
    gameUrl: row['GameUrl'],
  });
}

export function validateStoredPuzzleRow(
  row: Readonly<Record<string, unknown>>
): PuzzleValidation {
  return validatePuzzleFields({
    id: row['id'],
    fen: row['fen'],
    moves: row['moves'],
    rating: row['rating'],
    ratingDeviation: row['rating_deviation'],
    popularity: row['popularity'],
    plays: row['nb_plays'],
    themes: listCell(row['themes']),
    openingTags: listCell(row['opening_tags']),
    gameUrl: row['game_url'],
  });
}

export function validatePuzzleRecord(
  row: Readonly<Record<string, unknown>>
): PuzzleValidation {
  return 'PuzzleId' in row
    ? validateLichessPuzzleRow(row)
    : validateStoredPuzzleRow(row);
}

export function isLichessPuzzleHeader(header: readonly string[]): boolean {
  const base = LICHESS_PUZZLE_CSV_COLUMNS;
  return (
    (header.length === base.length ||
      (header.length === base.length + 1 &&
        header[base.length] === 'DailyDate')) &&
    base.every((column, index) => header[index] === column)
  );
}

export const lichessPuzzleSource: PuzzleCatalogueSource = {
  key: 'lichess',
  name: 'Lichess file',
  acceptsHeader: isLichessPuzzleHeader,
  read(record) {
    const result = validateLichessPuzzleRow(record);
    if (!result.ok) return null;
    const puzzle = result.puzzle;
    return {
      record: {
        id: puzzle.id,
        position: puzzle.fen,
        line: puzzle.moves,
        rating: puzzle.rating,
        ratingDeviation: puzzle.ratingDeviation,
        popularity: puzzle.popularity,
        plays: puzzle.plays,
        themes: puzzle.themes,
      },
      url: puzzle.sourceGameUrl,
      tags: puzzle.openingTags,
    };
  },
};
