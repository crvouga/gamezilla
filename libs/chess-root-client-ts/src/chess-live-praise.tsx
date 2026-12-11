import { t } from '@lingui/core/macro';
import type { ChessVerdict } from '@pkgs/chess-coach-shared-ts/game-review';
import type { MoveFact } from '@pkgs/chess-coach-shared-ts/move-facts';
import type { CoachRemark } from '@pkgs/turn-game-shared-ts/game-coach';
import {
  firstTold,
  forkedNames,
  type Lines,
  pieceName,
} from './chess-coach-names';
import { openingIdea } from './chess-opening-lines';

type PieceFact = Extract<
  MoveFact,
  { readonly kind: 'loses piece' | 'missed capture' | 'wins piece' }
>;

function praise(
  topic: string,
  lines: Lines,
  over: Partial<CoachRemark> = {}
): CoachRemark {
  return {
    topic,
    tone: 'praise',
    mood: 'pleased',
    patience: 2,
    lines,
    ...over,
  };
}

function brilliant(verdict: ChessVerdict): CoachRemark {
  const given = firstTold(verdict.merits, (fact) =>
    fact.kind === 'sacrifices' ? pieceName(fact.piece) : null
  );
  return praise(
    'brilliant',
    given === null
      ? [t`Brilliant. I nearly missed that one myself.`]
      : [
          t`Brilliant. You gave up the ${given}, and it works.`,
          t`A ${given} for something better. That's brilliant.`,
        ],
    { mood: 'delighted', patience: 0 }
  );
}

function great(): CoachRemark {
  return praise('great', [
    t`Great find. Nothing else I can see comes close.`,
    t`That's the move. The others were much weaker.`,
    t`Well spotted. There was really only one good move there.`,
  ]);
}

function winsPiece(fact: PieceFact): CoachRemark | null {
  const piece = pieceName(fact.piece);
  if (fact.piece === 'p') return null;
  return praise(
    'wins piece',
    fact.unguarded
      ? [
          t`That ${piece} was loose, and you saw it.`,
          t`A free ${piece}. Good eyes.`,
        ]
      : [
          t`Their ${piece} for something smaller. A good deal.`,
          t`You come out ahead on that one.`,
        ]
  );
}

function gainRemark(fact: MoveFact): CoachRemark | null {
  switch (fact.kind) {
    case 'mates':
      return praise('mates', [t`Checkmate. Beautifully done.`], {
        mood: 'delighted',
        patience: 0,
      });
    case 'promotes':
      return praise(
        'promotes',
        [
          t`All the way. A new piece on the board.`,
          t`That pawn earned its promotion.`,
        ],
        { mood: 'delighted', patience: 1 }
      );
    case 'forks': {
      const targets = forkedNames(fact);
      return praise('forks', [
        t`Fork! You hit ${targets} at once.`,
        t`Two targets, one move: ${targets}. They can't save both.`,
      ]);
    }
    case 'wins piece':
      return winsPiece(fact);
    default:
      return lineRemark(fact);
  }
}

function lineRemark(fact: MoveFact): CoachRemark | null {
  switch (fact.kind) {
    case 'pins': {
      const piece = pieceName(fact.piece);
      const behind = pieceName(fact.behind);
      if (fact.behind === 'k')
        return praise('pins', [
          t`A pin. That ${piece} is stuck: its king is right behind it.`,
          t`Pinned. The ${piece} can't move without giving up its king.`,
        ]);
      return praise('pins', [
        t`A pin. If that ${piece} moves, the ${behind} behind it is exposed.`,
        t`That ${piece} is stuck in front of its ${behind}. Pile on.`,
      ]);
    }
    case 'skewers': {
      const behind = pieceName(fact.behind);
      return praise('skewers', [
        t`A skewer. When the front piece moves, the ${behind} is next.`,
      ]);
    }
    case 'double check':
      return praise('double check', [t`Double check. Their king has to run.`]);
    case 'discovers check':
      return praise('discovers check', [
        t`A discovered check. One piece moves, another one bites.`,
      ]);
    default:
      return null;
  }
}

function once(topic: string, lines: Lines): CoachRemark {
  return praise(topic, lines, { patience: 4, once: true });
}

function ideaRemark(fact: MoveFact): CoachRemark | null {
  switch (fact.kind) {
    case 'castles':
      return once('castles', [
        t`Castled. The king is tucked away and the rook joins in.`,
        t`Good, the king is home safe. Now you can think about attacking.`,
        t`King safe, rook awake. Two jobs, one move.`,
      ]);
    case 'passed pawn':
      return once('passed pawn', [
        t`Your pawn on ${fact.square} is past all of theirs. It could go far.`,
        t`That makes a passed pawn on ${fact.square}. Look after it.`,
      ]);
    case 'seventh rank':
      return once('seventh rank', [
        t`A rook on the seventh rank. It's a nuisance there, in a good way.`,
      ]);
    case 'outpost':
      return once('outpost', [
        t`The knight settles on ${fact.square}. No pawn can ever chase it off.`,
      ]);
    case 'open file':
      return once('open file', [
        t`The rook takes the open ${fact.file}-file. That's where rooks belong.`,
      ]);
    default:
      return null;
  }
}

const WELL_PLAYED: ReadonlySet<ChessVerdict['grade']> = new Set<
  ChessVerdict['grade']
>(['great', 'best', 'excellent', 'good', 'book']);

export function praiseRemarks(verdict: ChessVerdict): readonly CoachRemark[] {
  if (verdict.grade === 'brilliant') return [brilliant(verdict)];
  if (!WELL_PLAYED.has(verdict.grade)) return [];
  const merits = verdict.retakes
    ? verdict.merits.filter(({ kind }) => kind !== 'wins piece')
    : verdict.merits;
  const gain = firstTold(merits, gainRemark);
  if (gain !== null) return [gain];
  if (verdict.grade === 'great') return [great()];
  const idea = firstTold(verdict.merits, ideaRemark);
  return idea === null ? [] : [idea];
}

export function openingRemarks(verdict: ChessVerdict): readonly CoachRemark[] {
  if (verdict.opening === null) return [];
  const idea = openingIdea(verdict.opening);
  return idea === null
    ? []
    : [
        {
          topic: `opening ${verdict.opening}`,
          tone: 'guide',
          mood: 'calm',
          patience: 2,
          once: true,
          lines: [idea],
        },
      ];
}
