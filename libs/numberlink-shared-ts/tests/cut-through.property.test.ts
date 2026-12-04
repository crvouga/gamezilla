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
import { present } from '@pkgs/assert-root-shared-ts/present';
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
    const original = present(
      before.paths.find((entry) => entry.pairId === tail.pairId),
      'before.paths.find( (entry) => entry.pairId === tail.pairId )'
    );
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
