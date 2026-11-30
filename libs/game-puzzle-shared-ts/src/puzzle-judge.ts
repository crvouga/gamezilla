import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzleGame } from './puzzle-setup';
import { canonicalAction, playPuzzleAction } from './puzzle-setup';

export type PuzzleMoveAccepted = {
  readonly kind: 'correct';
  readonly via: 'line' | 'win' | 'transposition';
  readonly action: string;
  readonly label: string;
  readonly position: string;
  readonly line: readonly string[];
  readonly ends: boolean;
};

export type PuzzleMoveJudgement =
  | PuzzleMoveAccepted
  | {
      readonly kind: 'wrong';
      readonly action: string;
      readonly label: string;
    }
  | { readonly kind: 'illegal' };

function playLine(
  game: PuzzleGame,
  position: string,
  actions: readonly string[]
): string | null {
  let current = position;
  for (const action of actions) {
    const played = playPuzzleAction(game, current, action);
    if (played === null) return null;
    current = played.played.position;
  }
  return current;
}

function transposedLine(args: {
  readonly game: PuzzleGame;
  readonly position: string;
  readonly line: readonly string[];
  readonly idx: number;
  readonly played: string;
}): readonly string[] | null {
  const { game, position, line, idx, played } = args;
  const stride = puzzleLineLayout(game.puzzles).solverStep;
  const expected = line[idx];
  const between = line.slice(idx + 1, idx + stride);
  const later = line[idx + stride];
  if (expected === undefined || later === undefined) return null;
  if (played !== later) return null;
  const stored = playLine(game, position, [expected, ...between, later]);
  const swapped = playLine(game, position, [later, ...between, expected]);
  if (stored === null || swapped === null) return null;
  const same =
    game.puzzles.judge?.samePosition ?? ((a: string, b: string) => a === b);
  if (!same(stored, swapped)) return null;
  const transposed = [...line];
  transposed[idx] = later;
  transposed[idx + stride] = expected;
  return transposed;
}

export function judgePuzzleAction(args: {
  readonly game: PuzzleGame;
  readonly position: string;
  readonly line: readonly string[];
  readonly idx: number;
  readonly solverSide: GameSide;
  readonly action: string;
}): PuzzleMoveJudgement {
  const { game, position, line, idx } = args;
  const played = playPuzzleAction(game, position, args.action);
  if (played === null) return { kind: 'illegal' };
  const accept = (
    via: PuzzleMoveAccepted['via'],
    followed: readonly string[],
    ends: boolean
  ): PuzzleMoveAccepted => ({
    kind: 'correct',
    via,
    action: played.action,
    label: played.played.label,
    position: played.played.position,
    line: followed,
    ends,
  });
  if (played.played.winner === args.solverSide)
    return accept('win', [...line.slice(0, idx), played.action], true);
  const expected = line[idx];
  if (
    expected !== undefined &&
    canonicalAction(game, position, expected) === played.action
  )
    return accept('line', line, idx + 1 >= line.length);
  const transposed = transposedLine({
    game,
    position,
    line,
    idx,
    played: played.action,
  });
  if (transposed !== null) return accept('transposition', transposed, false);
  return { kind: 'wrong', action: played.action, label: played.played.label };
}
