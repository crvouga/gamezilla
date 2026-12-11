import {
  ChessGameReviewer,
  type ChessReviewMove,
  type ChessVerdict,
} from '@pkgs/chess-coach-shared-ts/game-review';
import type {
  GameCoach,
  GameReviewer,
  MoveVerdict,
  ReviewRequest,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { RecordedMove } from '@pkgs/turn-game-shared-ts/game-rules';
import { suggestChess } from './chess-hints';
import {
  greetChess,
  ownRemarks,
  planChess,
  theirRemarks,
  watchChess,
} from './chess-live-lines';
import { purposeOf } from './chess-move-lines';
import { readingChess, recapChess } from './chess-recap';
import { ChessReviewer } from './chess-review-lines';
import { ChessSecondLook } from './chess-second-look';

function chessMoves(moves: readonly RecordedMove[]): ChessReviewMove[] {
  const known: ChessReviewMove[] = [];
  for (const move of moves) {
    if (move.action === undefined) break;
    known.push({
      uci: move.action,
      san: move.label,
      before: move.before,
      after: move.after,
    });
  }
  return known;
}

function betterThan(verdict: ChessVerdict): MoveVerdict['better'] {
  const { better } = verdict;
  return better === null
    ? null
    : {
        action: better.uci,
        label: better.san,
        reason: purposeOf(better.merits),
      };
}

function reviewChess(request: ReviewRequest): GameReviewer {
  const moves = chessMoves(request.moves);
  const from = request.from ?? 0;
  const reviewer =
    request.quick === true
      ? new ChessSecondLook(moves, from)
      : new ChessGameReviewer(moves, { from });
  const words = new ChessReviewer(request.viewer);
  let ply = from;
  return {
    total: reviewer.total,
    think: () => reviewer.think(),
    next: (): MoveVerdict | null => {
      const verdict = reviewer.next();
      const move = moves[ply];
      if (verdict === null || move === undefined) return null;
      ply += 1;
      return {
        ply,
        side: verdict.side,
        label: move.san,
        grade: verdict.grade,
        firstSeatShare: verdict.whiteShare,
        score: verdict.score,
        accuracy: verdict.accuracy,
        better: betterThan(verdict),
        message: words.comment(verdict),
        mood: words.mood(verdict),
        remarks:
          verdict.side === request.viewer
            ? ownRemarks(verdict)
            : theirRemarks(verdict),
      };
    },
  };
}

export const chessCoach: GameCoach = {
  review: reviewChess,
  suggest: suggestChess,
  greet: greetChess,
  watch: watchChess,
  outlook: planChess,
  reading: readingChess,
  recap: recapChess,
};

export type ChessCoach = typeof chessCoach;
