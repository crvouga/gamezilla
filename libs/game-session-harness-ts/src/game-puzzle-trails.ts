import type { PuzzleMoveJudgement } from '@libs/game-puzzle-shared-ts/puzzle-judge';
import { judgePuzzleAction } from '@libs/game-puzzle-shared-ts/puzzle-judge';
import type { PuzzleGame } from '@libs/game-puzzle-shared-ts/puzzle-setup';
import type { PuzzleRecord } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';
import type { TurnHarnessGame } from './harness-game';
import type { PuzzleFixture, PuzzleFixtureMove } from './known-puzzles';

export function puzzlesOf(game: TurnHarnessGame) {
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  const known = game.fixtures.puzzles;
  if (puzzles === undefined || known === undefined) return null;
  const puzzleGame: PuzzleGame = { rules: game.shared.turnGame.rules, puzzles };
  return { puzzleGame, known };
}

export function rulesTrail(
  rules: GameRules,
  record: PuzzleRecord
): readonly string[] {
  const trail = [record.position];
  for (const action of record.line) {
    const played = rules.play(trail.at(-1) ?? '', action, '', []);
    if (played === null) break;
    trail.push(played.position);
  }
  return trail;
}

export function judged(
  puzzleGame: PuzzleGame,
  fixture: PuzzleFixture,
  move: PuzzleFixtureMove
): PuzzleMoveJudgement {
  return judgePuzzleAction({
    game: puzzleGame,
    position: rulesTrail(puzzleGame.rules, fixture.record)[move.at] ?? '',
    line: fixture.record.line,
    idx: move.at,
    solverSide: fixture.solverSide,
    action: move.action,
  });
}

export const kindOf = (verdict: PuzzleMoveJudgement) =>
  verdict.kind === 'correct' ? `correct (${verdict.via})` : verdict.kind;
