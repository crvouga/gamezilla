import { expect, test } from 'bun:test';
import { sokobanGameClient } from '@libs/sokoban-client-ts/sokoban-game-client';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { sokobanStarterPack } from '@libs/sokoban-shared-ts/sokoban-starter-pack';
import type { TableCue } from '@pkgs/turn-game-shared-ts/game-cue';

const SOKOBAN_TABLE_CUES: readonly TableCue[] = ['move', 'push', 'crate-home'];

function cuesOfWitness(
  definition: string,
  witness: readonly string[]
): readonly (readonly TableCue[])[] {
  const cues = sokobanGameClient.puzzleContent?.cues;
  if (typeof cues !== 'function')
    throw new Error('Sokoban declares its cues as a function');
  const { rules } = sokobanPuzzleContent;
  const initial = rules.initial(definition);
  if (!initial.accepted) throw new Error('A starter puzzle must be readable');
  let state = initial.state;
  return witness.map((action) => {
    const next = rules.apply(definition, state, action);
    if (!next.accepted) throw new Error(`A starter witness move: ${action}`);
    const made = cues({
      before: state,
      after: next.state,
      action,
      mover: 'viewer',
      definition,
    });
    state = next.state;
    return made;
  });
}

test('every move of every starter puzzle sounds exactly one of the sokoban cues', () => {
  for (const puzzle of sokobanStarterPack.puzzles)
    for (const made of cuesOfWitness(puzzle.definition, puzzle.witness)) {
      expect(made).toHaveLength(1);
      expect(SOKOBAN_TABLE_CUES).toEqual(expect.arrayContaining(made));
    }
});

test('the move that solves a starter puzzle brings its last crate home', () => {
  for (const puzzle of sokobanStarterPack.puzzles)
    expect(cuesOfWitness(puzzle.definition, puzzle.witness).at(-1)).toEqual([
      'crate-home',
    ]);
});
