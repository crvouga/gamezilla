import type { PuzzlesCapability } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type {
  GameRules,
  GameSide,
  PlayedPosition,
} from '@pkgs/turn-game-shared-ts/game-rules';

export type PuzzleGame = {
  readonly rules: GameRules;
  readonly puzzles: PuzzlesCapability;
};

export type PlayedPuzzleAction = {
  readonly action: string;
  readonly played: PlayedPosition;
};

export function canonicalAction(
  game: PuzzleGame,
  position: string,
  action: string
): string {
  const trimmed = action.trim();
  return game.puzzles.judge?.canonical?.(position, trimmed) ?? trimmed;
}

export function playPuzzleAction(
  game: PuzzleGame,
  position: string,
  action: string
): PlayedPuzzleAction | null {
  const canonical = canonicalAction(game, position, action);
  const played = game.rules.play(position, canonical, '', []);
  return played === null ? null : { action: canonical, played };
}

export type PuzzleSetup =
  | {
      readonly kind: 'ready';
      readonly solveIdx: 0 | 1;
      readonly displayPosition: string;
      readonly solverSide: GameSide;
      readonly status: 'solving' | 'solved';
    }
  | { readonly kind: 'invalid' };

export function setupPuzzle(
  game: PuzzleGame,
  position: string,
  line: readonly string[]
): PuzzleSetup {
  const setup = line[0];
  if (setup === undefined || !game.rules.recognizes(position))
    return { kind: 'invalid' };
  const played = playPuzzleAction(game, position, setup);
  if (played === null) return { kind: 'invalid' };
  const layout = puzzleLineLayout(game.puzzles);
  return {
    kind: 'ready',
    solveIdx: layout.start,
    displayPosition: layout.start === 0 ? position : played.played.position,
    solverSide: played.played.turn,
    status: line.length <= layout.start ? 'solved' : 'solving',
  };
}

export function positionTrail(
  game: PuzzleGame,
  position: string,
  line: readonly string[],
  through: number
): readonly string[] {
  const trail: string[] = [];
  if (!game.rules.recognizes(position)) return trail;
  let current = position;
  for (const action of line.slice(0, Math.max(0, through))) {
    const played = playPuzzleAction(game, current, action);
    if (played === null) return trail;
    current = played.played.position;
    trail.push(current);
  }
  return trail;
}

export function positionAt(
  game: PuzzleGame,
  position: string,
  line: readonly string[],
  solveIdx: number
): string | null {
  if (
    solveIdx === 0 &&
    puzzleLineLayout(game.puzzles).start === 0 &&
    game.rules.recognizes(position)
  )
    return position;
  return positionTrail(game, position, line, solveIdx).at(-1) ?? null;
}
