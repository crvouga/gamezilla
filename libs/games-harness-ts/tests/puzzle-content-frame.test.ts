import { expect, test } from 'bun:test';
import type { PuzzleContentFrame } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { GAME_PUZZLE_PACKS } from '@libs/games-shared-ts/game-puzzle-packs';
import type {
  BundledPuzzle,
  PuzzleContent,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import { present } from './present-value';

function solutionStates(
  content: PuzzleContent,
  puzzle: BundledPuzzle
): readonly string[] {
  const start = content.rules.initial(puzzle.definition);
  if (!start.accepted) return [];
  const states = [start.state];
  for (const action of puzzle.witness) {
    const change = content.rules.apply(
      puzzle.definition,
      present(states.at(-1), 'states.at(-1)'),
      action
    );
    if (!change.accepted) break;
    states.push(change.state);
  }
  return states;
}

function unlabelled(
  content: PuzzleContent,
  frame: PuzzleContentFrame,
  puzzle: BundledPuzzle
): readonly string[] {
  return solutionStates(content, puzzle).flatMap((state) => {
    const figures = Object.keys(
      content.statistics?.(puzzle.definition, state) ?? {}
    );
    const status = frame.turnStatus(puzzle.definition, state);
    return [
      ...figures.filter(
        (figure) => (frame.stats[figure]?.() ?? '').trim() === ''
      ),
      ...(status !== null && status.trim() === '' ? ['status'] : []),
    ].map((what) => `${puzzle.id}: ${what}`);
  });
}

const PLAY_EVERY_SEEDED_SOLUTION_MS = 60_000;

test(
  'the solo frame names every figure and status of every seeded puzzle',
  async () => {
    const { GAME_CLIENT_DEFINITIONS } = await import(
      '@libs/games-client-ts/game-plugins.client'
    );
    const checked: string[] = [];
    for (const definition of GAME_DEFINITIONS) {
      const content = definition.puzzleContent;
      const frame = GAME_CLIENT_DEFINITIONS.find(
        (client) => client.id === definition.id
      )?.puzzleContent?.frame;
      if (content === undefined || frame === undefined) continue;
      await definition.turnGame?.rules.prepare?.();
      const puzzles = [
        ...(GAME_PUZZLE_PACKS.find((seeded) => seeded.gameId === definition.id)
          ?.packs ?? []),
        ...(content.starter === undefined ? [] : [content.starter]),
      ].flatMap((pack) => pack.puzzles);
      expect({
        game: definition.id,
        unlabelled: puzzles.flatMap((puzzle) =>
          unlabelled(content, frame, puzzle)
        ),
      }).toEqual({ game: definition.id, unlabelled: [] });
      if (puzzles.length > 0) checked.push(definition.id);
    }
    expect(checked.length).toBeGreaterThan(0);
  },
  PLAY_EVERY_SEEDED_SOLUTION_MS
);
