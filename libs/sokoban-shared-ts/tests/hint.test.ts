import { expect, test } from 'bun:test';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { sokobanStarterPack } from '@libs/sokoban-shared-ts/sokoban-starter-pack';

const { rules, hint } = sokobanPuzzleContent;
const MAX_HINTS = 500;

function hintFor(definition: string, state: string): string {
  const action = hint?.(definition, state);
  if (action === null || action === undefined) throw new Error('no hint');
  return action;
}

function play(definition: string, state: string): string {
  const changed = rules.apply(definition, state, hintFor(definition, state));
  if (!changed.accepted) throw new Error('hint was refused by the rules');
  return changed.state;
}

test('Sokoban offers a hint', () => {
  expect(hint).toBeDefined();
});

test('following hints solves every starter puzzle', () => {
  for (const puzzle of sokobanStarterPack.puzzles) {
    const initial = rules.initial(puzzle.definition);
    if (!initial.accepted) throw new Error('starter puzzle refused');
    let state = initial.state;
    for (
      let step = 0;
      step < MAX_HINTS && !rules.complete(puzzle.definition, state);
      step += 1
    ) {
      state = play(puzzle.definition, state);
    }
    expect(rules.complete(puzzle.definition, state)).toBe(true);
    expect(hint?.(puzzle.definition, state)).toBeNull();
  }
});

test('a hint after a wasted move still leads to a solution', () => {
  const puzzle = sokobanStarterPack.puzzles[0];
  if (puzzle === undefined) throw new Error('no starter puzzle');
  const initial = rules.initial(puzzle.definition);
  if (!initial.accepted) throw new Error('starter puzzle refused');
  const detours = ['u', 'd', 'l', 'r'].flatMap((action) => {
    const change = rules.apply(puzzle.definition, initial.state, action);
    return change.accepted ? [change.state] : [];
  });
  expect(detours.length).toBeGreaterThan(0);
  for (const detour of detours) {
    let state = detour;
    for (
      let step = 0;
      step < MAX_HINTS && !rules.complete(puzzle.definition, state);
      step += 1
    )
      state = play(puzzle.definition, state);
    expect(rules.complete(puzzle.definition, state)).toBe(true);
  }
});

test('no hint is offered for a board or position that cannot be read', () => {
  expect(hint?.('not a board', '{}')).toBeNull();
});
