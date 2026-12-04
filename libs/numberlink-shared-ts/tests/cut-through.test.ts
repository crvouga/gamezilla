import { expect, test } from 'bun:test';
import {
  extendNumberlinkDrawing,
  startNumberlinkDrawing,
} from '@libs/numberlink-shared-ts/numberlink-drawing';
import { applyNumberlinkAction } from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  Cell,
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { rowBoard } from './numberlink-fixtures';

const BOARD = rowBoard(5, 4).definition;

// regression: numberlink-blocked-cell-discards-stroke
test('pressing against another pair endpoint leaves the stroke intact and still committable', () => {
  const start = present(
    startNumberlinkDrawing(BOARD, { paths: [] }, { x: 0, y: 0 }),
    'startNumberlinkDrawing(BOARD, { paths: [] }, { x: 0, y: 0 })'
  );
  const down = extendNumberlinkDrawing(BOARD, start, { x: 0, y: 1 });
  expect(down.outcome).toBe('blocked');
  expect(down.drawing).toBe(start);
  const right = extendNumberlinkDrawing(BOARD, down.drawing, { x: 1, y: 0 });
  expect(right.outcome).toBe('extended');
  expect(applyNumberlinkAction(BOARD, { paths: [] }, right.drawing).valid).toBe(
    true
  );
});

// regression: numberlink-drawing-cannot-cut-through-pipes
test('drawing across a saved path cuts it back to the part attached to its start', () => {
  const crossing = (cells: readonly Cell[]) =>
    applyNumberlinkAction(
      BOARD,
      {
        paths: [
          {
            pairId: 'row-1',
            cells: [0, 1, 2, 3, 4].map((x) => ({ x, y: 1 })),
          },
        ],
      },
      { pairId: 'row-0', cells }
    );
  const result = crossing([
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 1 },
    { x: 2, y: 2 },
  ]);
  expect(result).toEqual({
    valid: true,
    value: {
      paths: [
        {
          pairId: 'row-1',
          cells: [
            { x: 0, y: 1 },
            { x: 1, y: 1 },
          ],
        },
        {
          pairId: 'row-0',
          cells: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 2, y: 0 },
            { x: 2, y: 1 },
            { x: 2, y: 2 },
          ],
        },
      ],
    },
  });
});

test('backtracking over the trail shortens the drawing and a matched endpoint stops it', () => {
  const open: NumberlinkDefinition = {
    ...BOARD,
    width: 3,
    height: 3,
    pairs: [
      {
        id: 'only',
        label: '1',
        color: 'red',
        endpoints: [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
        ],
      },
    ],
  };
  let drawing = present(
    startNumberlinkDrawing(open, { paths: [] }, { x: 0, y: 0 }),
    'startNumberlinkDrawing(open, { paths: [] }, { x: 0, y: 0 })'
  );
  drawing = extendNumberlinkDrawing(open, drawing, { x: 1, y: 0 }).drawing;
  drawing = extendNumberlinkDrawing(open, drawing, { x: 1, y: 1 }).drawing;
  const back = extendNumberlinkDrawing(open, drawing, { x: 1, y: 0 });
  expect(back.outcome).toBe('backtracked');
  expect(back.drawing.cells).toHaveLength(2);
  const forward = extendNumberlinkDrawing(open, back.drawing, { x: 2, y: 0 });
  expect(forward.outcome).toBe('extended');
  const past = extendNumberlinkDrawing(open, forward.drawing, { x: 2, y: 1 });
  expect(past.outcome).toBe('unchanged');
  expect(past.drawing).toBe(forward.drawing);
});

test('starting on a saved path resumes it from the touched cell and an empty cell starts nothing', () => {
  const saved: NumberlinkState = {
    paths: [
      {
        pairId: 'row-0',
        cells: [0, 1, 2].map((x) => ({ x, y: 0 })),
      },
    ],
  };
  expect(
    startNumberlinkDrawing(BOARD, saved, { x: 1, y: 0 })?.cells
  ).toHaveLength(2);
  expect(startNumberlinkDrawing(BOARD, saved, { x: 3, y: 2 })).toBeNull();
});

// regression: numberlink-skipped-cells
test('a stroke sampled at opposite ends of a row fills every cell', () => {
  const start = { pairId: 'row-0', cells: [{ x: 0, y: 0 }] };
  const move = extendNumberlinkDrawing(BOARD, start, { x: 4, y: 0 });
  expect(move.drawing.cells).toEqual([0, 1, 2, 3, 4].map((x) => ({ x, y: 0 })));
});
