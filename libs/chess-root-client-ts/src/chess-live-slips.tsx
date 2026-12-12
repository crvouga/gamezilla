import { t } from '@lingui/core/macro';
import type { ChessVerdict } from '@pkgs/chess-coach-shared-ts/game-review';
import type { MoveFact } from '@pkgs/chess-coach-shared-ts/move-facts';
import type { CoachRemark } from '@pkgs/turn-game-shared-ts/game-coach';
import { firstTold, type Lines, pieceName } from './chess-coach-names';

export const SLIP = {
  loose: 'slip loose piece',
  unclaimed: 'slip free piece',
  missedMate: 'slip missed mate',
  mated: 'slip allowed mate',
  fork: 'slip missed fork',
  opening: 'slip opening',
  king: 'slip king',
  sacrifice: 'slip sacrifice',
  swing: 'slip swing',
} as const;

type Fact<Kind extends MoveFact['kind']> = Extract<
  MoveFact,
  { readonly kind: Kind }
>;
type PieceFact = Fact<'loses piece' | 'missed capture' | 'wins piece'>;

const CRITIQUE = { tone: 'critique', mood: 'concerned' } as const;

function missedMate(): CoachRemark {
  return {
    ...CRITIQUE,
    topic: SLIP.missedMate,
    minimumTurns: 0,
    lines: [
      t`There was a checkmate there. Look at every check before you move.`,
      t`Checkmate slipped by. When their king looks stuck, try your checks first.`,
      t`You had a checkmate. It may come around again, so keep watching their king.`,
    ],
  };
}

function allowedMate(moves: number): CoachRemark {
  return {
    ...CRITIQUE,
    topic: SLIP.mated,
    mood: 'alarmed',
    minimumTurns: 0,
    lines:
      moves === 1
        ? [
            t`They can give mate in one. Where could your king have been safer?`,
            t`Their next move can be checkmate. Your king needed help first.`,
          ]
        : [
            t`Your king is in real trouble now. Look for a way to give it room.`,
            t`That opens the door to your king. Expect a string of checks.`,
          ],
  };
}

function looseLines(
  fact: PieceFact
): Pick<CoachRemark, 'lines' | 'repeatLines'> {
  const piece = pieceName(fact.piece);
  const { square } = fact;
  return {
    lines: fact.unguarded
      ? [
          t`That leaves your ${piece} on ${square} with nothing guarding it.`,
          t`Your ${piece} on ${square} lost its defender.`,
          t`Your ${piece} on ${square} is there for the taking.`,
        ]
      : [
          t`Your ${piece} on ${square} can be taken by something smaller.`,
          t`Your ${piece} on ${square} is worth more than what's attacking it.`,
        ],
    repeatLines: [
      t`Now the ${piece} on ${square} is loose. Before you let go, ask what you stop guarding.`,
      t`Your ${piece} on ${square} needs support. Which piece could cover it?`,
    ],
  };
}

function minimumTurnsFor({ piece }: PieceFact): CoachRemark['minimumTurns'] {
  if (piece === 'p') return 4;
  return piece === 'q' || piece === 'r' ? 0 : 1;
}

function losesPiece(fact: PieceFact): CoachRemark {
  return {
    ...CRITIQUE,
    ...looseLines(fact),
    topic: SLIP.loose,
    minimumTurns: minimumTurnsFor(fact),
  };
}

function missedCapture(fact: PieceFact): CoachRemark {
  const piece = pieceName(fact.piece);
  const { square } = fact;
  return {
    ...CRITIQUE,
    topic: SLIP.unclaimed,
    mood: 'curious',
    minimumTurns: fact.piece === 'p' ? 4 : 1,
    lines: fact.unguarded
      ? [
          t`Their ${piece} on ${square} was free to take.`,
          t`There was a capture on ${square}. Who could take that ${piece}?`,
          t`Nothing was guarding their ${piece} on ${square}.`,
        ]
      : [
          t`You could have won their ${piece} on ${square} for something smaller.`,
          t`Their ${piece} on ${square} was worth more than the piece attacking it.`,
        ],
    repeatLines: [
      t`Their ${piece} on ${square} was free too. Scan for loose pieces before you move.`,
      t`The ${piece} on ${square} was loose. Try checking captures first.`,
    ],
  };
}

function missedFork(): CoachRemark {
  return {
    ...CRITIQUE,
    topic: SLIP.fork,
    mood: 'curious',
    minimumTurns: 2,
    lines: [
      t`There was a fork there: one move hitting two pieces.`,
      t`A fork went by. Look for a move that makes two threats at once.`,
    ],
  };
}

function openingSlip(lines: Lines): CoachRemark {
  return {
    ...CRITIQUE,
    topic: SLIP.opening,
    mood: 'kind',
    minimumTurns: 2,
    lines,
  };
}

function kingSlip(lines: Lines): CoachRemark {
  return { ...CRITIQUE, topic: SLIP.king, minimumTurns: 2, lines };
}

function lapseRemark(fact: MoveFact): CoachRemark | null {
  switch (fact.kind) {
    case 'early queen':
      return openingSlip([
        t`An early queen can be a target. Which knight or bishop could help?`,
        t`They can gain time by attacking your queen. Try bringing out a knight first.`,
      ]);
    case 'moves again':
      return openingSlip([
        t`That piece has moved already. The others are still waiting their turn.`,
        t`Which piece is still on its starting square?`,
      ]);
    case 'slow pawn':
      return openingSlip([
        t`A pawn on the edge can wait. Get a piece out first.`,
        t`The fight is in the center for now, not out on the side.`,
      ]);
    case 'gives up castling':
      return kingSlip([
        t`That gives up castling. Your king will need shelter another way.`,
        t`No more castling after that. Mind the king.`,
      ]);
    case 'loosens king':
      return kingSlip([
        t`Those pawns were your king's cover. Push them with care.`,
        t`That opens a gap by your king.`,
      ]);
    default:
      return null;
  }
}

function slipRemark(fact: MoveFact): CoachRemark | null {
  switch (fact.kind) {
    case 'missed mate':
      return missedMate();
    case 'allowed mate':
      return allowedMate(fact.moves);
    case 'loses piece':
      return losesPiece(fact);
    case 'missed capture':
      return missedCapture(fact);
    case 'missed fork':
      return missedFork();
    default:
      return lapseRemark(fact);
  }
}

function swing(verdict: ChessVerdict): CoachRemark | null {
  if (verdict.grade === 'inaccuracy') return null;
  const { shareBefore, shareAfter } = verdict;
  const remark = { ...CRITIQUE, topic: SLIP.swing, minimumTurns: 1 } as const;
  if (shareBefore >= 0.7 && shareAfter < 0.55)
    return {
      ...remark,
      lines: [
        t`You were well ahead. That lets them back in.`,
        t`The game is closer now. What's their next threat?`,
      ],
    };
  if (shareBefore >= 0.45 && shareAfter < 0.35)
    return {
      ...remark,
      lines: [
        t`They have the edge now. What can you protect first?`,
        t`They get the better of it after that. Look at what they want next.`,
      ],
    };
  return null;
}

function offered(fact: MoveFact): CoachRemark | null {
  if (fact.kind !== 'sacrifices') return null;
  const piece = pieceName(fact.piece);
  return {
    ...CRITIQUE,
    topic: SLIP.sacrifice,
    mood: 'curious',
    minimumTurns: 1,
    lines: [
      t`After giving up the ${piece}, what can you get in return?`,
      t`A ${piece} is a lot to give. Make every move count now.`,
      t`Before offering a ${piece}, try playing out their best reply.`,
    ],
  };
}

const LOST_ANYWAY = 0.08;
const WON_ANYWAY = 0.92;

export function slipRemarks(verdict: ChessVerdict): readonly CoachRemark[] {
  if (verdict.shareBefore <= LOST_ANYWAY) return [];
  const bold = firstTold(verdict.merits, offered);
  if (bold !== null) return verdict.grade === 'inaccuracy' ? [] : [bold];
  const told = firstTold(verdict.faults, slipRemark);
  if (verdict.shareAfter >= WON_ANYWAY)
    return told?.topic === SLIP.missedMate ? [told] : [];
  if (told !== null) return [told];
  const turned = swing(verdict);
  return turned === null ? [] : [turned];
}
