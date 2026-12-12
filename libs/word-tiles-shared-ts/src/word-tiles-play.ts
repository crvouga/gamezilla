import { present } from '@pkgs/assert-root-shared-ts/present';
import { type PublicAction, parseAction } from './word-tiles-action';
import { cellName } from './word-tiles-board';
import { evaluatePlacement, type PlacementScore } from './word-tiles-placement';
import {
  decodePosition,
  encodePosition,
  leadingSeats,
  type WordTilesEnding,
  type WordTilesPosition,
} from './word-tiles-position';
import { RULESET } from './word-tiles-ruleset';

export type PlayedAction = {
  readonly position: WordTilesPosition;
  readonly score: PlacementScore | null;
  readonly label: string;
};

export function endingAfter(
  rackLeft: number,
  bagLeft: number,
  scoreless: number
): WordTilesEnding | null {
  if (rackLeft === 0 && bagLeft === 0) return 'out';
  return scoreless >= RULESET.scorelessTurnLimit ? 'scoreless' : null;
}

export function settledScores(
  scores: readonly number[],
  values: readonly number[],
  ending: WordTilesEnding,
  mover: number
): readonly number[] {
  const left = values.reduce((sum, v) => sum + v, 0);
  return scores.map((score, seat) =>
    ending === 'out' && seat === mover
      ? score + left
      : score - present(values[seat], 'values[seat]')
  );
}

function plausibleEnd(
  values: readonly number[],
  racks: readonly number[]
): boolean {
  return (
    values.length === racks.length &&
    values.every((v, seat) =>
      racks[seat] === 0
        ? v === 0
        : v <= present(racks[seat], 'racks[seat]') * 10
    )
  );
}

type Turn = {
  readonly position: WordTilesPosition;
  readonly action: PublicAction;
  readonly racks: readonly number[];
  readonly bag: number;
  readonly gained: number;
  readonly score: PlacementScore | null;
  readonly board: string;
  readonly label: string;
};

function finishTurn(turn: Turn): PlayedAction | null {
  const { position, action, racks, bag } = turn;
  const mover = position.turn;
  const scoreless = turn.gained > 0 ? 0 : position.scoreless + 1;
  const ending = endingAfter(
    present(racks[mover], 'racks[mover]'),
    bag,
    scoreless
  );
  if ((ending === null) !== (action.end === null)) return null;
  if (action.end !== null && !plausibleEnd(action.end, racks)) return null;
  const scores = position.scores.map((s, seat) =>
    seat === mover ? s + turn.gained : s
  );
  return {
    score: turn.score,
    label: turn.label,
    position: {
      ...position,
      board: turn.board,
      racks,
      bag,
      scores:
        ending === null || action.end === null
          ? scores
          : settledScores(scores, action.end, ending, mover),
      turn: ending === null ? (mover + 1) % position.seats : mover,
      scoreless: Math.min(scoreless, RULESET.scorelessTurnLimit),
      ended: ending,
    },
  };
}

function placementLabel(score: PlacementScore, first: number): string {
  const words = score.words.map((w) => w.word).join(' ');
  return `${words} ${cellName(first)} ${score.total}`;
}

export function playAction(
  position: WordTilesPosition,
  action: PublicAction
): PlayedAction | null {
  if (position.ended !== null) return null;
  const mover = position.turn;
  const rack = present(position.racks[mover], 'position.racks[mover]');
  const base = { position, action, board: position.board, score: null };
  if (action.kind === 'pass')
    return finishTurn({
      ...base,
      racks: position.racks,
      bag: position.bag,
      gained: 0,
      label: 'pass',
    });
  if (action.kind === 'exchange') {
    if (position.bag < RULESET.exchangeMinimumBag || action.count > rack)
      return null;
    return finishTurn({
      ...base,
      racks: position.racks,
      bag: position.bag,
      gained: 0,
      label: `exchange ${action.count}`,
    });
  }
  if (action.placed.length > rack) return null;
  const evaluation = evaluatePlacement(position.board, action.placed);
  if (!evaluation.ok) return null;
  const drawn = Math.min(action.placed.length, position.bag);
  return finishTurn({
    ...base,
    board: evaluation.board,
    score: evaluation.score,
    gained: evaluation.score.total,
    racks: position.racks.map((r, seat) =>
      seat === mover ? r - action.placed.length + drawn : r
    ),
    bag: position.bag - drawn,
    label: placementLabel(
      evaluation.score,
      present(action.placed[0], 'action.placed[0]').cell
    ),
  });
}

export function playEncoded(
  positionText: string,
  actionText: string
): { readonly position: string; readonly played: PlayedAction } | null {
  const position = decodePosition(positionText);
  const action = parseAction(actionText);
  if (position === null || action === null) return null;
  const played = playAction(position, action);
  return played === null
    ? null
    : { position: encodePosition(played.position), played };
}

export function winningSeats(position: WordTilesPosition): readonly number[] {
  return position.ended === null ? [] : leadingSeats(position);
}

export function finalScoring(
  position: WordTilesPosition,
  lastAction: string | null | undefined
) {
  const values = parseAction(lastAction ?? '')?.end;
  if (!position.ended || values?.length !== position.seats) return [];
  const adjustments = settledScores(
    values.map(() => 0),
    values,
    position.ended,
    position.turn
  );
  return position.scores.map((total, seat) => {
    const adjustment = present(adjustments[seat], 'seat adjustment');
    return { before: total - adjustment, adjustment, total };
  });
}
