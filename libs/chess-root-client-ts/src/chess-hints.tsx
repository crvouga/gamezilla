import { t } from '@lingui/core/macro';
import {
  type ChessSuggestion,
  suggestChessMove,
} from '@pkgs/chess-coach-shared-ts/coach-suggestion';
import type { MoveFact } from '@pkgs/chess-coach-shared-ts/move-facts';
import { threatTo } from '@pkgs/chess-coach-shared-ts/threats';
import type { CoachSuggestion } from '@pkgs/turn-game-shared-ts/game-coach';
import { firstTold, pieceName } from './chess-coach-names';
import { purposeOf } from './chess-move-lines';

function tacticIdea(fact: MoveFact): string | null {
  switch (fact.kind) {
    case 'sacrifices':
      return t`Something bold works here. What would you give up for more?`;
    case 'forks':
      return t`One move here attacks two things at once.`;
    case 'wins piece':
      return t`Something of theirs is there to be won.`;
    case 'pins':
    case 'skewers':
      return t`Two of their pieces are lined up. Can you use that?`;
    case 'double check':
    case 'discovers check':
      return t`One of your pieces is hiding an attack. Move it out of the way.`;
    case 'promotes':
      return t`One of your pawns is nearly there.`;
    default:
      return null;
  }
}

function quietIdea(fact: MoveFact): string | null {
  switch (fact.kind) {
    case 'castles':
      return t`Think about your king's safety.`;
    case 'checks':
      return t`Look at your checks.`;
    case 'trades':
      return t`There's a capture worth making.`;
    case 'develops':
      return t`One of your pieces hasn't joined the game yet.`;
    case 'centre':
      return t`The center is worth fighting for.`;
    case 'passed pawn':
      return t`One of your pawns wants to run.`;
    case 'open file':
    case 'seventh rank':
      return t`One of your rooks could be doing more.`;
    default:
      return null;
  }
}

function threatIdea(position: string): string | null {
  const threat = threatTo(position);
  if (threat === null) return null;
  return threat.kind === 'mate'
    ? t`They're threatening checkmate. Stop that first.`
    : t`One of your pieces is in danger. Start there.`;
}

function mateIdea(moves: number): string {
  return moves === 1
    ? t`There's a checkmate on the board. Find it!`
    : t`There's a forced checkmate here. Start with your checks.`;
}

function ideaOf(position: string, found: ChessSuggestion): string {
  if (found.mate !== null) return mateIdea(found.mate);
  return (
    firstTold(found.merits, tacticIdea) ??
    threatIdea(position) ??
    firstTold(found.merits, quietIdea) ??
    t`No fireworks here. Which of your pieces could be doing more?`
  );
}

export function suggestChess(position: string): CoachSuggestion | null {
  const found = suggestChessMove(position);
  if (found === null) return null;
  const piece = pieceName(found.piece);
  const move = t`Try ${found.san}.`;
  return {
    action: found.uci,
    label: found.san,
    steps: [
      ideaOf(position, found),
      t`Look at your ${piece} on ${found.from}.`,
      `${move} ${purposeOf(found.merits)}`.trim(),
    ],
  };
}
