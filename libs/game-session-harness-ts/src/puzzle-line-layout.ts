import type { PuzzleLinePoint } from '@libs/harness-ts/parameter-types';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { rulesTrail } from './game-puzzle-trails';
import type { TurnHarnessGame } from './harness-game';
import type { PuzzleFixture } from './known-puzzles';

export function knownPuzzleLinePoint(
  game: TurnHarnessGame,
  fixture: PuzzleFixture,
  point: PuzzleLinePoint
): { readonly move: number; readonly of: number; readonly position: string } {
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  if (puzzles === undefined) throw new Error(`${game.label} offers no puzzles`);
  const layout = puzzleLineLayout(puzzles);
  const end = fixture.record.line.length;
  const move = {
    start: layout.start,
    end,
    'before-last': end - 1,
    first: 1,
    continuation: layout.start + layout.solverStep,
  }[point];
  const position = rulesTrail(game.shared.turnGame.rules, fixture.record)[move];
  if (position === undefined)
    throw new Error(`${fixture.record.id} has no ${point} position`);
  return { move, of: end, position };
}

export function knownPuzzlePreviousPoint(
  game: TurnHarnessGame,
  fixture: PuzzleFixture,
  reached: number
): { readonly move: number; readonly position: string } {
  const move = reached - 1;
  const position = rulesTrail(game.shared.turnGame.rules, fixture.record)[move];
  if (position === undefined)
    throw new Error(`${fixture.record.id} has no position before ${reached}`);
  return { move, position };
}
