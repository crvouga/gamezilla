import { expect, test } from 'bun:test';
import { crossroads } from '@libs/numberlink-shared-ts/numberlink-crossroads';
import {
  decodeNumberlinkDefinition,
  encodeNumberlinkDefinition,
  validateNumberlinkDefinition,
} from '@libs/numberlink-shared-ts/numberlink-definition';
import {
  extendNumberlinkDrawing,
  startNumberlinkDrawing,
} from '@libs/numberlink-shared-ts/numberlink-drawing';
import { numberlinkPuzzleContent as content } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import { solveNumberlink } from '@libs/numberlink-shared-ts/numberlink-solver';
import {
  applyNumberlinkAction,
  numberlinkComplete,
  previewNumberlinkAction,
  validateNumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-state';
import { neighbors } from '@libs/numberlink-shared-ts/numberlink-types';

function boardAt(index: number) {
  const result = decodeNumberlinkDefinition(
    crossroads.puzzles[index]?.definition ?? ''
  );
  if (!result.valid) throw new Error('Invalid puzzle');
  return result.value;
}
function path(pairId: string, width: number, ...cells: number[]) {
  return {
    pairId,
    cells: cells.map((i) => ({ x: i % width, y: Math.floor(i / width) })),
  };
}

test('every lesson round trips through draft JSON and solves from hints with saved snapshots', () => {
  for (const [index, puzzle] of crossroads.puzzles.entries()) {
    const board = boardAt(index);
    const definition = encodeNumberlinkDefinition(board);
    expect(decodeNumberlinkDefinition(definition)).toEqual({
      valid: true,
      value: board,
    });
    expect(content.validatePublication?.(puzzle.definition).valid).toBe(true);
    let state = '{"paths":[]}';
    for (const action of puzzle.witness) {
      expect(content.rules.validateState(definition, state).valid).toBe(true);
      const result = content.rules.apply(definition, state, action);
      if (!result.accepted) throw new Error(puzzle.title);
      state = result.state;
    }
    expect(content.rules.complete(definition, state)).toBe(true);
    state = '{"paths":[]}';
    for (let i = 0; i < board.pairs.length; i++) {
      const result = content.rules.apply(
        definition,
        state,
        content.hint?.(definition, state) ?? ''
      );
      if (!result.accepted) throw new Error(puzzle.title);
      state = result.state;
    }
    expect(content.rules.complete(definition, state)).toBe(true);
  }
});

test('one lane cannot claim the whole bridge, and clearing one preserves the other', () => {
  const board = boardAt(3);
  const a = path('A', 3, 1, 4, 7),
    b = path('B', 3, 3, 4, 5);
  const before = { paths: [a] };
  expect(numberlinkComplete(board, before)).toBe(false);
  const crossed = previewNumberlinkAction(before, b, board);
  expect(crossed.paths).toEqual([a, b]);
  expect(numberlinkComplete(board, crossed)).toBe(true);
  expect(applyNumberlinkAction(board, crossed, path('B', 3))).toEqual({
    valid: true,
    value: before,
  });
  expect(
    validateNumberlinkState(board, { paths: [path('A', 3, 1, 4, 3)] }).valid
  ).toBe(false);
  expect(
    validateNumberlinkState(board, { paths: [path('A', 3, 1, 0)] }).valid
  ).toBe(false);
});

test('portals move and undo as a unit and may be resumed after lifting', () => {
  const board = boardAt(4);
  const start = path('B', 4, 3, 2);
  const jump = extendNumberlinkDrawing(board, start, { x: 1, y: 0 }).drawing;
  expect(jump).toEqual(path('B', 4, 3, 2, 1, 10));
  expect(extendNumberlinkDrawing(board, jump, { x: 2, y: 0 }).drawing).toEqual(
    start
  );
  const state = { paths: [jump] };
  expect(startNumberlinkDrawing(board, state, { x: 2, y: 2 })).toEqual(jump);
  expect(
    validateNumberlinkState(board, { paths: [path('B', 4, 3, 2, 1)] }).valid
  ).toBe(false);
  expect(
    validateNumberlinkState(board, { paths: [path('B', 4, 3, 2, 1, 5)] }).valid
  ).toBe(false);
});

test('six neighbors share hex edges and all three crossings are independent', () => {
  const board = boardAt(5);
  expect(neighbors(board, { x: 1, y: 1 })).toHaveLength(6);
  const lines = [
    path('A', 3, 1, 4, 8),
    path('B', 3, 2, 4, 7),
    path('C', 3, 3, 4, 5),
  ];
  expect(numberlinkComplete(board, { paths: lines })).toBe(true);
  expect(
    numberlinkComplete(board, {
      paths: lines.map((p) => ({ ...p, cells: [...p.cells].reverse() })),
    })
  ).toBe(true);
  expect(
    validateNumberlinkState(board, { paths: [path('C', 3, 3, 2)] }).valid
  ).toBe(false);
});

test('walls are bidirectional, blocked boards are unsolvable and invalid placements are rejected', () => {
  const board = boardAt(1);
  expect(
    extendNumberlinkDrawing(board, path('A', 4, 0), { x: 1, y: 0 }).outcome
  ).toBe('blocked');
  expect(
    validateNumberlinkState(board, { paths: [path('A', 4, 3, 2, 1, 0)] }).valid
  ).toBe(false);
  const locked = {
    ...board,
    walls: [
      ...(board.walls ?? []),
      [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
      ],
    ],
  };
  expect(solveNumberlink(locked).status).toBe('unsolvable');
  for (const invalid of [
    { holes: [{ x: 0, y: 0 }] },
    { bridges: [{ x: 0, y: -1 }] },
    {
      portals: [
        [
          { x: 1, y: 0 },
          { x: 1, y: 0 },
        ],
      ],
    },
    {
      walls: [
        [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      ],
    },
  ]) {
    expect(validateNumberlinkDefinition({ ...board, ...invalid }).valid).toBe(
      false
    );
  }
});
