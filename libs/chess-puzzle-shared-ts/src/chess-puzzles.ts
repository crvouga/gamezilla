import { isSamePosition } from '@pkgs/chess-rules-shared-ts/fen';
import { applyUci } from '@pkgs/chess-rules-shared-ts/moves';
import { parseUci } from '@pkgs/chess-rules-shared-ts/uci';
import type {
  PuzzleRecord,
  PuzzlesCapability,
} from '@pkgs/turn-game-shared-ts/game-puzzles';
import { lichessPuzzleSource } from './puzzle-records';
import { puzzlePositionKey, validatePuzzleFields } from './puzzle-validation';
import { isBoardSquare } from './recommendation-arrows';

function fieldsOf(record: PuzzleRecord) {
  return {
    id: record.id,
    fen: record.position,
    moves: record.line.join(' '),
    rating: record.rating,
    ratingDeviation: record.ratingDeviation,
    popularity: record.popularity,
    plays: record.plays,
    themes: record.themes,
    openingTags: [],
    gameUrl: null,
  };
}

export const chessPuzzles: PuzzlesCapability = {
  namespace: '',
  content: {
    validate(record) {
      const verdict = validatePuzzleFields(fieldsOf(record));
      return verdict.ok
        ? { ok: true }
        : { ok: false, reason: verdict.reason, detail: verdict.detail };
    },
    positionKey: (record) =>
      puzzlePositionKey(record.position.split(' '), record.line),
  },
  judge: {
    canonical(position, action) {
      const spelled = action.trim().toLowerCase();
      const played = applyUci(position, spelled);
      return played.ok ? played.uci : spelled;
    },
    samePosition: isSamePosition,
  },
  marks(_position, action) {
    const move = parseUci(action);
    return move === null ? null : { from: move.from, to: move.to };
  },
  isCell: isBoardSquare,
  source: lichessPuzzleSource,
};
