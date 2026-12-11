import { t } from '@lingui/core/macro';
import {
  type CoachMood,
  type CoachWords,
  isRegretted,
  type MoveVerdict,
  type RecapRequest,
  sideReview,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { Lines } from './chess-coach-names';
import { SLIP } from './chess-live-slips';

function hashed(id: string): number {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return sum;
}

function chosen(id: string, lines: Lines): string {
  return lines[hashed(id) % lines.length] ?? '';
}

type Story = {
  readonly lines: Lines;
  readonly mood: CoachMood;
  readonly steady?: true;
};

type Shape = {
  readonly low: number;
  readonly high: number;
  readonly accuracy: number;
};

const SETTLED_PLY = 6;

function shapeOf(request: RecapRequest): Shape {
  const own = request.verdicts
    .filter(({ ply }) => ply > SETTLED_PLY)
    .map(({ firstSeatShare }) =>
      request.viewer === 'white' ? firstSeatShare : 1 - firstSeatShare
    );
  return {
    low: Math.min(0.5, ...own),
    high: Math.max(0.5, ...own),
    accuracy:
      request.viewer === null
        ? 0
        : sideReview(request.verdicts, request.viewer).accuracy,
  };
}

function wonStory({ low }: Shape): Story {
  if (low <= 0.2)
    return {
      mood: 'delighted',
      lines: [
        t`What a comeback. You were in real trouble and turned it around.`,
        t`You never gave up on that one, and it paid off.`,
      ],
    };
  if (low >= 0.42)
    return {
      mood: 'delighted',
      steady: true,
      lines: [
        t`In control from start to finish.`,
        t`A clean win. They never really got going.`,
        t`You made that look easy.`,
      ],
    };
  return {
    mood: 'pleased',
    lines: [
      t`Well fought. It swung both ways, and you came out on top.`,
      t`A good win. It wasn't all smooth, but you held your nerve.`,
    ],
  };
}

function lostStory({ high, accuracy }: Shape): Story {
  if (high >= 0.8)
    return {
      mood: 'kind',
      lines: [
        t`You were winning at one point, so the hard part is already there.`,
        t`That one got away. You had them, and that counts for something.`,
      ],
    };
  if (accuracy >= 80)
    return {
      mood: 'kind',
      lines: [
        t`You played well. They were just a little sharper.`,
        t`A close one, with a lot of good moves in it.`,
      ],
    };
  return {
    mood: 'kind',
    lines: [
      t`Tough game. There's one thing worth taking from it.`,
      t`They had the better of that one. Let's see where it turned.`,
    ],
  };
}

function drawnStory({ low, high }: Shape): Story {
  if (low <= 0.15)
    return {
      mood: 'pleased',
      lines: [t`You saved a draw from a very hard position. Well held.`],
    };
  if (high >= 0.85)
    return {
      mood: 'kind',
      lines: [t`A draw, though you had chances for more.`],
    };
  return {
    mood: 'calm',
    lines: [t`A fair draw. Neither side gave way.`],
  };
}

function storyOf(request: RecapRequest): Story {
  const shape = shapeOf(request);
  if (request.outcome === 'won') return wonStory(shape);
  if (request.outcome === 'lost') return lostStory(shape);
  if (request.outcome === 'drawn') return drawnStory(shape);
  return {
    mood: 'calm',
    lines: [t`I've read through the whole game.`],
  };
}

function swingOf(
  verdicts: readonly MoveVerdict[],
  verdict: MoveVerdict
): number {
  const before = verdicts[verdict.ply - 2]?.firstSeatShare ?? 0.5;
  return Math.abs(verdict.firstSeatShare - before);
}

const BIG_SWING = 0.2;

function turningPoint(request: RecapRequest): string | null {
  const { verdicts, viewer, outcome } = request;
  if (outcome === 'drawn') return null;
  const blamed = verdicts.filter(
    ({ grade, side }) =>
      isRegretted(grade) &&
      (viewer === null ||
        outcome === null ||
        (side === viewer) === (outcome === 'lost'))
  );
  const turn = blamed.reduce<MoveVerdict | null>(
    (most, verdict) =>
      swingOf(verdicts, verdict) > (most === null ? 0 : swingOf(verdicts, most))
        ? verdict
        : most,
    null
  );
  if (turn === null || swingOf(verdicts, turn) < BIG_SWING) return null;
  const move = Math.ceil(turn.ply / 2);
  return t`It turned on move ${move}, with ${turn.label}.`;
}

function lessonLine(topic: string): string | null {
  switch (topic) {
    case SLIP.sacrifice:
      return t`Next time: before you give up a piece, find the move that wins it back.`;
    case SLIP.loose:
      return t`Next time: check what each move leaves unguarded.`;
    case SLIP.unclaimed:
      return t`Next time: look for free pieces before anything else.`;
    case SLIP.missedMate:
      return t`Next time: try every check before you settle on a move.`;
    case SLIP.mated:
      return t`Next time: keep an escape square for your king.`;
    case SLIP.fork:
      return t`Next time: look for one move that makes two threats.`;
    case SLIP.opening:
      return t`Next time: get every piece out before you attack.`;
    case SLIP.king:
      return t`Next time: keep the pawns by your king at home.`;
    default:
      return null;
  }
}

function lessonOf({ verdicts, viewer }: RecapRequest): string | null {
  const counts = new Map<string, number>();
  for (const { side, remarks } of verdicts)
    for (const { tone, topic } of remarks)
      if (side === viewer && tone === 'critique')
        counts.set(topic, (counts.get(topic) ?? 0) + 1);
  const [most] = [...counts].sort(([, a], [, b]) => b - a);
  return most === undefined ? null : lessonLine(most[0]);
}

function highlight({ verdicts, viewer }: RecapRequest): string | null {
  const best = verdicts.find(
    ({ side, grade }) =>
      side === viewer && (grade === 'brilliant' || grade === 'great')
  );
  if (best === undefined) return null;
  const move = Math.ceil(best.ply / 2);
  return t`Your best moment was ${best.label}, on move ${move}.`;
}

export function recapChess(request: RecapRequest): CoachWords {
  const story = storyOf(request);
  const parts = [
    chosen(request.id, story.lines),
    story.steady === true ? null : turningPoint(request),
    request.outcome === 'won'
      ? (highlight(request) ?? lessonOf(request))
      : (lessonOf(request) ?? highlight(request)),
  ];
  return {
    mood: story.mood,
    message: parts.filter((part) => part !== null).join(' '),
  };
}

export function readingChess(id: string): CoachWords {
  return {
    mood: 'thinking',
    message: chosen(id, [
      t`Reading your game. Give me a moment.`,
      t`Let me look through that one.`,
      t`Going back over the moves.`,
    ]),
  };
}
