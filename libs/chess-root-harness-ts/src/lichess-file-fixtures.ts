/**
 * Lines of chess's puzzle file, a Lichess file, written from the rules of
 * chess: every good puzzle opens with a pawn step for each side from the
 * starting position, and every broken one moves a rook through pawns.
 */

import type { PuzzleFileFixtures } from '@libs/game-session-harness-ts/puzzle-file-fixtures';

const HEADER =
  'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags';
const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';

function line(id: string, moves: string): string {
  return `${id},${FEN},${moves},1400,80,100,43,middlegame short,,`;
}

/** Three puzzles, each a different pair of pawn steps for every `sequence`. */
function rows(
  sequence: number,
  broken: boolean
): readonly [string, string, string] {
  const row = (index: number) => {
    const variant = sequence * 3 + index;
    const white = FILES[variant % 8];
    const black = FILES[Math.floor(variant / 8) % 8];
    return line(
      `load-${sequence}-${index}`,
      broken ? 'a1a8 a7a6' : `${white}2${white}3 ${black}7${black}6`
    );
  };
  return [row(0), row(1), row(2)];
}

export const LICHESS_FILE_FIXTURES: PuzzleFileFixtures = {
  header: HEADER,
  puzzles: (sequence) => rows(sequence, false),
  brokenUpdates: (sequence) => rows(sequence, true),
  broken: (index) =>
    line(`broken-${String(index)}`, `${FILES[index % 8]}1h8 a7a6`),
  copy: (puzzle, copy) =>
    puzzle.replace(/^([^,]+)/, (id) => `${id}-copy-${String(copy)}`),
  notAPuzzleFile: 'This is not a puzzle file.',
};
