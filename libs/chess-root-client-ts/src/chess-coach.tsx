import { t } from '@lingui/core/macro';
import {
  type ChessSuggestion,
  loosePieceOfMover,
  suggestChessMove,
} from '@pkgs/chess-rules-shared-ts/coach-suggestion';
import {
  ChessGameReviewer,
  type ChessReviewMove,
  type ChessVerdict,
} from '@pkgs/chess-rules-shared-ts/game-review';
import type {
  CoachSuggestion,
  GameCoach,
  GameReviewer,
  MoveVerdict,
  ReviewRequest,
} from '@pkgs/turn-game-shared-ts/game-coach';
import { isRegretted } from '@pkgs/turn-game-shared-ts/game-coach';
import type { RecordedMove } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  chessComment,
  chessGain,
  chessIdea,
  pieceName,
} from './chess-coach-lines';

const QUICK_NODES = 12_000;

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

function spoken(
  verdict: ChessVerdict,
  ply: number,
  viewer: ReviewRequest['viewer']
): string {
  const comment = chessComment(verdict, ply);
  const gift =
    viewer !== null && verdict.side !== viewer && isRegretted(verdict.grade);
  return gift ? t`Your opponent slipped. ${comment}` : comment;
}

function reviewChess(request: ReviewRequest): GameReviewer {
  const moves = chessMoves(request.moves);
  const from = request.from ?? 0;
  const reviewer = new ChessGameReviewer(moves, {
    from,
    ...(request.quick === true ? { nodes: QUICK_NODES } : {}),
  });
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
        better:
          verdict.better === null
            ? null
            : { action: verdict.better.uci, label: verdict.better.san },
        comment: spoken(verdict, ply, request.viewer),
      };
    },
  };
}

function nudge(found: ChessSuggestion): string {
  if (found.mate === 1) return t`There's a checkmate on the board. Find it!`;
  if (found.mate !== null)
    return t`There's a forced checkmate here. Start with a check or a threat.`;
  const piece = pieceName(found.piece);
  return chessGain(found.merits) === null
    ? t`Take another look at your ${piece} on ${found.from}.`
    : t`Your ${piece} on ${found.from} can win something.`;
}

function suggestChess(position: string): CoachSuggestion | null {
  const found = suggestChessMove(position);
  if (found === null) return null;
  const why = chessGain(found.merits) ?? chessIdea(found.merits);
  const move = t`I'd play ${found.san}.`;
  return {
    action: found.uci,
    label: found.san,
    nudge: nudge(found),
    reason: why === null ? move : `${move} ${why}`,
  };
}

function warnChess(position: string): string | null {
  const loose = loosePieceOfMover(position);
  return loose === null
    ? null
    : t`Careful: your ${pieceName(loose.piece)} on ${loose.square} is attacked and nothing defends it.`;
}

export const chessCoach: GameCoach = {
  review: reviewChess,
  suggest: suggestChess,
  warn: warnChess,
};

export type ChessCoach = typeof chessCoach;
