import { expect, test } from 'bun:test';
import {
  extendNumberlinkDrawing,
  severedTails,
  startNumberlinkDrawing,
} from '@libs/numberlink-shared-ts/numberlink-drawing';
import {
  applyNumberlinkAction,
  validateNumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  Cell,
  NumberlinkAction,
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { rowBoard } from './numberlink-fixtures';

const BOARD = rowBoard(5, 4).definition;
const DIRECTIONS: readonly Cell[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

const stroke = fc.record({
  start: fc.record({
    x: fc.integer({ min: 0, max: 4 }),
    y: fc.integer({ min: 0, max: 3 }),
  }),
  steps: fc.array(fc.integer({ min: 0, max: 3 }), { maxLength: 24 }),
});

function drawStroke(
  definition: NumberlinkDefinition,
  state: NumberlinkState,
  input: { readonly start: Cell; readonly steps: readonly number[] }
): NumberlinkAction | null {
  let drawing = startNumberlinkDrawing(definition, state, input.start);
  for (const step of input.steps) {
    const last = drawing?.cells.at(-1);
    const direction = DIRECTIONS[step];
    if (drawing === null || last === undefined || direction === undefined)
      break;
    drawing = extendNumberlinkDrawing(definition, drawing, {
      x: last.x + direction.x,
      y: last.y + direction.y,
    }).drawing;
  }
  return drawing;
}

function prefixOf(shorter: readonly Cell[], longer: readonly Cell[]): boolean {
  return shorter.every(
    (cell, index) => cell.x === longer[index]?.x && cell.y === longer[index]?.y
  );
}

function expectOnlyShortenedBy(
  before: NumberlinkState,
  after: NumberlinkState,
  action: NumberlinkAction
): void {
  expect(validateNumberlinkState(BOARD, after).valid).toBe(true);
  for (const path of before.paths) {
    if (path.pairId === action.pairId) continue;
    const next = after.paths.find((entry) => entry.pairId === path.pairId);
    const kept = next?.cells ?? [];
    expect(
      kept.length > 1 || kept.length === 0 || path.cells.length === 1
    ).toBe(true);
    expect(prefixOf(kept, path.cells)).toBe(true);
  }
  for (const tail of severedTails(before, after)) {
    if (tail.pairId === action.pairId) continue;
    const original = before.paths.find(
      (entry) => entry.pairId === tail.pairId
    )!;
    const kept =
      after.paths.find((entry) => entry.pairId === tail.pairId)?.cells ?? [];
    const joined = [...kept, ...tail.cells.slice(kept.length > 0 ? 1 : 0)];
    expect(joined).toEqual([...original.cells]);
  }
}

test('any sequence of gestures keeps the board valid, cuts only to a start-attached prefix and reports exactly what retracted', () => {
  assertProperty(
    'gesture sequences',
    fc.property(fc.array(stroke, { maxLength: 12 }), (strokes) => {
      let state: NumberlinkState = { paths: [] };
      for (const input of strokes) {
        const action = drawStroke(BOARD, state, input);
        if (action === null) continue;
        const result = applyNumberlinkAction(BOARD, state, action);
        expect(result.valid).toBe(true);
        if (!result.valid) return;
        expectOnlyShortenedBy(state, result.value, action);
        state = result.value;
      }
    })
  );
});

test('a drawing never loses a cell to a refused step: steps either extend, backtrack, block or do nothing', () => {
  assertProperty(
    'drawing steps',
    fc.property(stroke, (input) => {
      const drawing = drawStroke(BOARD, { paths: [] }, input);
      if (drawing === null) return;
      expect(applyNumberlinkAction(BOARD, { paths: [] }, drawing).valid).toBe(
        true
      );
      expect(
        new Set(drawing.cells.map((cell) => `${cell.x},${cell.y}`)).size
      ).toBe(drawing.cells.length);
    })
  );
});

// regression: numberlink-blocked-cell-discards-stroke
test('pressing against another pair endpoint leaves the stroke intact and still committable', () => {
  const start = startNumberlinkDrawing(BOARD, { paths: [] }, { x: 0, y: 0 })!;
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
  let drawing = startNumberlinkDrawing(open, { paths: [] }, { x: 0, y: 0 })!;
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
