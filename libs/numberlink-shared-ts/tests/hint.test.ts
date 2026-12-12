import { expect, test } from 'bun:test';
import { encodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import { numberlinkPuzzleContent } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import { TWO_ROWS } from './numberlink-fixtures';

const { rules, hint } = numberlinkPuzzleContent;
const DEFINITION = encodeNumberlinkDefinition(TWO_ROWS);

function startState(): string {
  const initial = rules.initial(DEFINITION);
  if (!initial.accepted) throw new Error('valid definition refused');
  return initial.state;
}

function hintFor(state: string): string {
  const action = hint?.(DEFINITION, state);
  if (action === null || action === undefined) throw new Error('no hint');
  return action;
}

function play(state: string, action: string): string {
  const changed = rules.apply(DEFINITION, state, action);
  if (!changed.accepted) throw new Error('hint was refused by the rules');
  return changed.state;
}

test('Numberlink offers a hint', () => {
  expect(hint).toBeDefined();
});

test('repeated hints draw every pair until the board is complete', () => {
  let state = startState();
  for (let step = 0; step < TWO_ROWS.pairs.length; step += 1) {
    expect(rules.complete(DEFINITION, state)).toBe(false);
    state = play(state, hintFor(state));
  }
  expect(rules.complete(DEFINITION, state)).toBe(true);
  expect(hint?.(DEFINITION, state)).toBeNull();
});

test('a hint replaces a pair drawn the wrong way', () => {
  const wrong = JSON.stringify({
    pairId: 'first',
    cells: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ],
  });
  const state = rules.apply(DEFINITION, startState(), wrong);
  if (!state.accepted) throw new Error('a partial path is allowed');
  let next = state.state;
  for (let step = 0; step < TWO_ROWS.pairs.length + 1; step += 1) {
    const action = hint?.(DEFINITION, next);
    if (action === null || action === undefined) break;
    next = play(next, action);
  }
  expect(rules.complete(DEFINITION, next)).toBe(true);
});

test('no hint is offered for a board that cannot be read', () => {
  expect(hint?.('not a board', '{}')).toBeNull();
  expect(hint?.(DEFINITION, 'not progress')).toBeNull();
});
