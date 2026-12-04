import { SubmitPuzzleMove } from '@libs/game-puzzle-shared-ts/play-messages';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { apply, puzzleCase, type send, started } from './puzzle-room';

export const errorOf = (result: ReturnType<typeof send>) =>
  result.ok ? null : result.error.type;

export function puzzleContext(game: TurnHarnessGame) {
  const c = puzzleCase(game);
  const { long, layout } = c;
  const first = long.solution[0] ?? '';
  const trail = c.trail(long);
  const wrong = { ...long.wrongMove };
  const followedTo = (at: number): RoomState => {
    let state = started(long);
    for (const action of long.solution.slice(
      0,
      (at - layout.start) / layout.solverStep
    ))
      state = apply(state, SubmitPuzzleMove({ uci: action }));
    return state;
  };
  const move = (action: string) => SubmitPuzzleMove({ uci: action });
  return { c, long, layout, first, trail, wrong, followedTo, move };
}

export type PuzzleContext = ReturnType<typeof puzzleContext>;

export function solutionCellsOf({ c, trail, layout, first }: PuzzleContext) {
  const marks = c.puzzles.marks(trail[layout.start] ?? '', first);
  if (marks === null) throw new Error(`${first} names no cells`);
  return { from: marks.from ?? marks.to, to: marks.to };
}
