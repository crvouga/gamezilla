import { compareCodeUnit } from './code-unit-compare';
import type {
  PuzzleInteractionRow,
  PuzzleOutcomeKind,
} from './interaction-entities';
import { isOutcomeKind, PUZZLE_INTERACTION_KIND } from './interaction-entities';

export function sliceCurrentPlay(
  interactions: readonly PuzzleInteractionRow[],
  puzzleId: string
): readonly PuzzleInteractionRow[] {
  const forPuzzle = interactions.filter((r) => r.puzzleId === puzzleId);
  let startIdx = -1;
  for (let i = forPuzzle.length - 1; i >= 0; i -= 1) {
    const row = forPuzzle[i];
    if (row !== undefined && row.kind === PUZZLE_INTERACTION_KIND.started) {
      startIdx = i;
      break;
    }
  }
  if (startIdx < 0) return [];
  return forPuzzle.slice(startIdx);
}

export function deriveCurrentPlayCounts(
  interactions: readonly PuzzleInteractionRow[],
  puzzleId: string
): { hintsUsed: number; wrongMoves: number } {
  const play = sliceCurrentPlay(interactions, puzzleId);
  let hintsUsed = 0;
  let wrongMoves = 0;
  for (const row of play) {
    if (row.kind === PUZZLE_INTERACTION_KIND.usedHint) hintsUsed += 1;
    if (row.kind === PUZZLE_INTERACTION_KIND.moved && row.correct === false) {
      wrongMoves += 1;
    }
  }
  return { hintsUsed, wrongMoves };
}

export function playOutcome(
  play: readonly PuzzleInteractionRow[]
): (PuzzleInteractionRow & { readonly kind: PuzzleOutcomeKind }) | null {
  return (
    play.find(
      (
        r
      ): r is PuzzleInteractionRow & {
        readonly kind: PuzzleOutcomeKind;
      } => isOutcomeKind(r.kind)
    ) ?? null
  );
}

export function deriveOutcomeScore(
  play: readonly PuzzleInteractionRow[]
): 0 | 0.5 | 1 {
  const outcomeAt = play.findIndex((r) => isOutcomeKind(r.kind));
  const outcome = play[outcomeAt];
  if (outcome === undefined) return 0;
  const before = play.slice(0, outcomeAt + 1);
  const { hintsUsed, wrongMoves } = deriveCurrentPlayCounts(
    before,
    outcome.puzzleId
  );
  if (outcome.kind === PUZZLE_INTERACTION_KIND.solved) {
    return hintsUsed === 0 && wrongMoves === 0 ? 1 : 0.5;
  }
  if (outcome.kind === PUZZLE_INTERACTION_KIND.failed && wrongMoves > 0) {
    return 0.5;
  }
  return 0;
}

export function deriveRecentlyAttemptedPuzzleIds(
  interactions: readonly PuzzleInteractionRow[],
  limit: number
): readonly string[] {
  const sorted = [...interactions].sort((a, b) => compareCodeUnit(b.at, a.at));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of sorted) {
    if (row.kind !== PUZZLE_INTERACTION_KIND.started) continue;
    if (seen.has(row.puzzleId)) continue;
    seen.add(row.puzzleId);
    out.push(row.puzzleId);
    if (out.length >= limit) break;
  }
  return out;
}

export function deriveCurrentStreak(
  interactions: readonly PuzzleInteractionRow[]
): number {
  const sorted = [...interactions].sort((a, b) => compareCodeUnit(b.at, a.at));
  let streak = 0;
  for (const row of sorted) {
    if (!isOutcomeKind(row.kind)) continue;
    if (row.kind === PUZZLE_INTERACTION_KIND.solved) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export function hasPlayOutcome(
  interactions: readonly PuzzleInteractionRow[],
  puzzleId: string
): boolean {
  return playOutcome(sliceCurrentPlay(interactions, puzzleId)) !== null;
}

export function hasPendingPlay(
  interactions: readonly PuzzleInteractionRow[],
  puzzleId: string
): boolean {
  const play = sliceCurrentPlay(interactions, puzzleId);
  return play.length > 0 && playOutcome(play) === null;
}
