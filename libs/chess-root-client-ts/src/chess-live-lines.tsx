import { t } from '@lingui/core/macro';
import { type GamePlan, planFor } from '@pkgs/chess-coach-shared-ts/game-plan';
import type { ChessVerdict } from '@pkgs/chess-coach-shared-ts/game-review';
import type { MoveFact } from '@pkgs/chess-coach-shared-ts/move-facts';
import { type Threat, threatTo } from '@pkgs/chess-coach-shared-ts/threats';
import {
  type CoachHabits,
  type CoachRemark,
  isRegretted,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { firstTold, type Lines, pieceName } from './chess-coach-names';
import { openingRemarks, praiseRemarks } from './chess-live-praise';
import { SLIP, slipRemarks } from './chess-live-slips';

function chance(
  topic: string,
  lines: Lines,
  over: Partial<CoachRemark> = {}
): CoachRemark {
  return {
    topic,
    tone: 'guide',
    mood: 'surprised',
    minimumTurns: 1,
    lines,
    ...over,
  };
}

function giftRemark(fact: MoveFact): CoachRemark | null {
  switch (fact.kind) {
    case 'allowed mate':
      return chance(
        'gift mate',
        [
          t`There's a way to give mate here. Which check would you try first?`,
          t`Their king is in trouble. Try every check.`,
        ],
        { minimumTurns: 0 }
      );
    case 'loses piece':
      return chance(
        'gift piece',
        [
          t`They've left something loose. Can you find it?`,
          t`One of their pieces isn't safe. Which one?`,
          t`Check each capture. What would they take back?`,
        ],
        {
          minimumTurns: fact.piece === 'p' ? 4 : 2,
          repeatLines: [
            t`Look once more for a piece you can win.`,
            t`Which of their pieces has the least support?`,
          ],
        }
      );
    case 'missed mate':
      return chance(
        'gift escape',
        [
          t`They missed a mate. Can you give your king some room?`,
          t`There's time to help your king. Which squares are safe?`,
        ],
        { minimumTurns: 0, mood: 'alarmed' }
      );
    default:
      return null;
  }
}

function giftRemarks(verdict: ChessVerdict): readonly CoachRemark[] {
  if (verdict.shareBefore <= 0.08) return [];
  const told = firstTold(verdict.faults, giftRemark);
  if (told !== null) return [told];
  return verdict.grade === 'blunder'
    ? [
        chance('gift', [
          t`What changed with that move? Look for a new way in.`,
          t`They've given you an opening. Take your time with this one.`,
        ]),
      ]
    : [];
}

export function ownRemarks(verdict: ChessVerdict): readonly CoachRemark[] {
  return isRegretted(verdict.grade)
    ? slipRemarks(verdict)
    : [...openingRemarks(verdict), ...praiseRemarks(verdict)];
}

export function theirRemarks(verdict: ChessVerdict): readonly CoachRemark[] {
  return isRegretted(verdict.grade)
    ? giftRemarks(verdict)
    : openingRemarks(verdict);
}

function threatRemark(threat: Threat): CoachRemark {
  const warning = { tone: 'guide', mood: 'concerned', once: true } as const;
  if (threat.kind === 'mate')
    return {
      ...warning,
      topic: 'threat mate',
      mood: 'alarmed',
      minimumTurns: 0,
      once: false,
      lines: [
        t`They're threatening mate. Can you block it or move your king?`,
        t`Your king needs help. What stops checkmate?`,
      ],
    };
  const piece = pieceName(threat.piece);
  const by = pieceName(threat.by);
  const { square } = threat;
  return {
    ...warning,
    topic: 'threat',
    subject: `${threat.piece}${square}`,
    minimumTurns: threat.piece === 'q' || threat.piece === 'r' ? 0 : 1,
    lines:
      threat.kind === 'loose'
        ? [
            t`Your ${piece} on ${square} is under attack, and nothing guards it.`,
            t`Mind your ${piece} on ${square}: it's attacked and alone.`,
            t`What is their ${by} looking at? Check your ${piece} on ${square}.`,
          ]
        : [
            t`Their ${by} is attacking your ${piece} on ${square}.`,
            t`Your ${piece} on ${square} is worth more than the ${by} attacking it.`,
          ],
  };
}

export function watchChess(position: string): readonly CoachRemark[] {
  const threat = threatTo(position);
  return threat === null ? [] : [threatRemark(threat)];
}

function openingPlanLines(kind: GamePlan['kind']): Lines | null {
  switch (kind) {
    case 'develop':
      return [
        t`Knights and bishops first. Point them at the center.`,
        t`Get your pieces out, one new piece each move.`,
        t`Fight for the center and bring your pieces out.`,
      ];
    case 'finish developing':
      return [
        t`Nearly there. Bring out the last of your pieces.`,
        t`Who's still at home? Get everyone into the game.`,
      ];
    case 'castle':
      return [
        t`Your pieces are out. Time to castle and get the king safe.`,
        t`Your king is still in the middle. Castling would help.`,
      ];
    case 'support queen':
      return [
        t`Your queen is out on its own. Send the others to help.`,
        t`Bring your knights and bishops out to back up the queen.`,
      ];
    default:
      return null;
  }
}

function balancePlanLines(kind: GamePlan['kind']): Lines | null {
  switch (kind) {
    case 'simplify':
      return [
        t`You're ahead. Trade pieces when you can and keep it simple.`,
        t`You have the extra material. Fair trades help you.`,
      ];
    case 'resist':
      return [
        t`You're behind, so keep pieces on and set them problems.`,
        t`Not over yet. Look for checks, threats and tricks.`,
      ];
    case 'mate lone king':
      return [
        t`Drive their king to the edge. Just watch out for stalemate.`,
        t`Bring your king up to help, and leave theirs a square until it's mate.`,
      ];
    case 'king walk':
      return [
        t`It's an endgame. Your king is a fighter now, so bring it forward.`,
        t`Few pieces left. Walk your king toward the middle.`,
      ];
    default:
      return null;
  }
}

function planLines(goal: GamePlan): Lines {
  switch (goal.kind) {
    case 'push passed pawn':
      return [
        t`Your pawn on ${goal.square} has no pawns in its way. Support it and push.`,
        t`That passed pawn on ${goal.square} is worth a lot. Keep it moving.`,
      ];
    case 'stop passed pawn':
      return [
        t`Their pawn on ${goal.square} wants to promote. Get a piece in front of it.`,
      ];
    case 'weak pawn':
      return [
        t`Their pawn on ${goal.square} has no pawns beside it to guard it. Aim there.`,
        t`Put pressure on ${goal.square}. That pawn is hard to defend.`,
      ];
    case 'open file':
      return [
        t`The ${goal.file}-file is wide open. A rook would like it there.`,
        t`Your rooks want an open road. Try the ${goal.file}-file.`,
      ];
    case 'attack centre king':
      return [
        t`Their king never left the middle. Open lines toward it.`,
        t`Their king is still in the center. Make it uncomfortable.`,
      ];
    default:
      return (
        openingPlanLines(goal.kind) ??
        balancePlanLines(goal.kind) ?? [
          t`Before each move: checks, captures, threats.`,
          t`Find your laziest piece and give it a better square.`,
          t`What does their last move want? Start there.`,
        ]
      );
  }
}

export function planChess(position: string, viewer: GameSide): CoachRemark {
  const goal = planFor(position, viewer === 'white' ? 'w' : 'b');
  return {
    topic: `plan ${goal.kind}`,
    tone: 'guide',
    mood: 'calm',
    minimumTurns: 0,
    lines: planLines(goal),
  };
}

function habitLines(habit: string): Lines | null {
  switch (habit) {
    case SLIP.sacrifice:
      return [
        t`Some bold sacrifices last time. Let's make sure they pay off today.`,
      ];
    case SLIP.loose:
      return [
        t`Some pieces were left unguarded last time. Let's keep them covered.`,
      ];
    case SLIP.unclaimed:
      return [
        t`A few free pieces got away last time. Check every capture today.`,
      ];
    case SLIP.missedMate:
      return [t`A checkmate slipped by last time. Try every check today.`];
    case SLIP.mated:
      return [
        t`Your king got caught last time. Give it room to breathe today.`,
      ];
    case SLIP.fork:
      return [t`Forks went by last time. Look for moves that do two things.`];
    case SLIP.opening:
      return [t`Let's work on the start: every piece out before you attack.`];
    case SLIP.king:
      return [t`Let's look after the king today. Keep those pawns in front.`];
    default:
      return null;
  }
}

export function greetChess(habits: CoachHabits): CoachRemark {
  const [habit] = Object.keys(habits).sort(
    (a, b) => (habits[b] ?? 0) - (habits[a] ?? 0)
  );
  const reminder = habit === undefined ? null : habitLines(habit);
  return {
    topic: reminder === null ? 'greeting' : `greeting ${habit}`,
    tone: 'guide',
    mood: 'pleased',
    minimumTurns: 0,
    lines: reminder ?? [
      t`Good to see you. I'll speak up when something matters.`,
      t`Ready when you are. Ask for a hint any time.`,
      t`New game. Pieces out, king safe, then we'll see.`,
      t`Let's play. Keep asking what their last move was for.`,
      t`Good luck. Look at every check and capture before you choose.`,
      t`Back for more? Let's find something new today.`,
    ],
  };
}
