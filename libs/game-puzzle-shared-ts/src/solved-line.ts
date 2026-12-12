import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { judgePuzzleAction } from './puzzle-judge';
import type { PuzzleGame } from './puzzle-setup';
import { playPuzzleAction, setupPuzzle } from './puzzle-setup';

export function solverActions(
  game: PuzzleGame,
  line: readonly string[]
): readonly string[] {
  const { start, solverStep } = puzzleLineLayout(game.puzzles);
  return line.filter(
    (_, index) => index >= start && (index - start) % solverStep === 0
  );
}

export function actionsSolvePuzzle(args: {
  readonly game: PuzzleGame;
  readonly position: string;
  readonly line: readonly string[];
  readonly actions: readonly string[];
}): boolean {
  const { game, actions } = args;
  const setup = setupPuzzle(game, args.position, args.line);
  if (setup.kind === 'invalid') return false;
  const { solverStep } = puzzleLineLayout(game.puzzles);
  let position = setup.displayPosition;
  let line = args.line;
  let index: number = setup.solveIdx;
  let solved = false;
  for (const action of actions) {
    if (solved) return false;
    const verdict = judgePuzzleAction({
      game,
      position,
      line,
      idx: index,
      solverSide: setup.solverSide,
      action,
    });
    if (verdict.kind !== 'correct') return false;
    line = verdict.line;
    position = verdict.position;
    const reply = line[index + 1];
    if (verdict.ends || reply === undefined) {
      solved = true;
      continue;
    }
    if (solverStep === 2) {
      const replied = playPuzzleAction(game, position, reply);
      if (replied === null) return false;
      position = replied.played.position;
    }
    index += solverStep;
    solved = index >= line.length;
  }
  return solved;
}
