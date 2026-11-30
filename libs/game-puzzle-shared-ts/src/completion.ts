import { compareCodeUnit } from './code-unit-compare';
import { deriveCurrentStreak, playOutcome, sliceCurrentPlay } from './derive';
import type {
  PuzzleInteractionRow,
  PuzzleOutcomeKind,
} from './interaction-entities';
import { isOutcomeKind } from './interaction-entities';
import { PUZZLE_RATING_DEFAULT } from './rating';
import type { PuzzleRatingEvent } from './rating-event';

export type PuzzleCompletionOutcome = PuzzleOutcomeKind;

export type PuzzleCompletion = {
  readonly outcome: PuzzleCompletionOutcome;
  readonly ratingBefore: number;
  readonly ratingAfter: number;
  readonly delta: number;
  readonly streak: number;
  readonly puzzleRating: number;
  readonly rated: boolean;
};

function isFirstOutcome(
  interactions: readonly PuzzleInteractionRow[],
  puzzleId: string,
  terminal: PuzzleInteractionRow
): boolean {
  const outcomes = interactions
    .filter((r) => r.puzzleId === puzzleId && isOutcomeKind(r.kind))
    .sort((a, b) => compareCodeUnit(a.at, b.at));
  const first = outcomes[0];
  return first !== undefined && first.at === terminal.at;
}

export type PuzzleCompletionInput = {
  readonly interactions: readonly PuzzleInteractionRow[];
  readonly puzzleId: string;
  readonly allInteractions: readonly PuzzleInteractionRow[];
  readonly ratingEvents: readonly PuzzleRatingEvent[];
  readonly profileRating: number;
};

export function derivePuzzleCompletion(
  args: PuzzleCompletionInput
): PuzzleCompletion | null {
  const play = sliceCurrentPlay(args.interactions, args.puzzleId);
  const terminal = playOutcome(play);
  if (terminal === null) return null;

  const event = args.ratingEvents.find((e) => e.puzzleId === args.puzzleId);
  const rated =
    event !== undefined &&
    isFirstOutcome(args.interactions, args.puzzleId, terminal);
  const rating =
    args.profileRating > 0 ? args.profileRating : PUZZLE_RATING_DEFAULT;
  const streak = deriveCurrentStreak(args.allInteractions);

  if (!rated) {
    return {
      outcome: terminal.kind as PuzzleCompletionOutcome,
      ratingBefore: rating,
      ratingAfter: rating,
      delta: 0,
      streak,
      puzzleRating: terminal.puzzleRating,
      rated: false,
    };
  }
  return {
    outcome: terminal.kind as PuzzleCompletionOutcome,
    ratingBefore: event.ratingBefore,
    ratingAfter: event.ratingAfter,
    delta: event.ratingAfter - event.ratingBefore,
    streak,
    puzzleRating: terminal.puzzleRating,
    rated: true,
  };
}
