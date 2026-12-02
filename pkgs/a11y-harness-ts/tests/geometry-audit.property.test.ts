import { expect, test } from 'bun:test';
import { geometryViolations } from '@pkgs/a11y-shared-ts/geometry-audit';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { clipper, node, PHONE, rect, snapshot } from './geometry-fixtures';

const COLUMN_WIDTH = 130;
const ROW_HEIGHT = 60;
const COLUMNS = 3;

const cellCount = fc.integer({ min: 0, max: 24 });
const side = fc.integer({ min: 24, max: 120 });

function gridControls(count: number, width: number, height: number) {
  return Array.from({ length: count }, (_, id) =>
    node(id, {
      rect: rect(
        8 + (id % COLUMNS) * COLUMN_WIDTH,
        8 + Math.floor(id / COLUMNS) * ROW_HEIGHT,
        Math.min(width, COLUMN_WIDTH - 8),
        Math.min(height, ROW_HEIGHT - 8)
      ),
    })
  );
}

test('controls placed apart inside a scrolling page raise nothing', () => {
  assertProperty(
    'a grid of controls is usable',
    fc.property(cellCount, side, side, (count, width, height) => {
      const controls = gridControls(count, width, height);
      const page = {
        scrollHeight: 8 + Math.ceil(count / COLUMNS) * ROW_HEIGHT,
      };
      expect(geometryViolations(snapshot(controls, page))).toEqual([]);
    })
  );
});

test('a control beyond the right edge is always unreachable', () => {
  assertProperty(
    'past the edge',
    fc.property(
      fc.integer({ min: PHONE.width, max: PHONE.width + 600 }),
      fc.integer({ min: 0, max: 700 }),
      side,
      (x, y, width) => {
        const control = node(0, { rect: rect(x, y, width, 48) });
        const found = geometryViolations(snapshot([control])).map(
          (v) => v.rule
        );
        expect(found).toContain('control-unreachable');
      }
    )
  );
});

test('a scroller never hides what it can scroll to', () => {
  assertProperty(
    'scroller reach',
    fc.property(fc.integer({ min: -400, max: 2000 }), side, (x, width) => {
      const strip = clipper(0, rect(0, 100, PHONE.width, 60), {
        overflowX: 'auto',
        overflowY: 'hidden',
        scrollWidth: 2400,
      });
      const tab = node(1, {
        parent: 0,
        block: 0,
        rect: rect(x, 100, width, 48),
      });
      expect(geometryViolations(snapshot([strip, tab]))).toEqual([]);
    })
  );
});

test('a hidden clip keeps only what it shows', () => {
  assertProperty(
    'hidden clip',
    fc.property(
      fc.integer({ min: 0, max: 60 }),
      fc.integer({ min: 60, max: 200 }),
      (shown, extra) => {
        const frame = clipper(0, rect(16, 100, 100, 44));
        const label = node(1, {
          kind: 'text',
          parent: 0,
          block: 0,
          rect: rect(16 + shown, 110, 100 + extra, 20),
        });
        const found = geometryViolations(snapshot([frame, label])).map(
          (v) => v.rule
        );
        expect(found).toContain('content-unreachable');
      }
    )
  );
});

test('judging is total and repeatable for any placement', () => {
  const box = fc.record({
    x: fc.integer({ min: -500, max: 900 }),
    y: fc.integer({ min: -500, max: 2000 }),
    width: fc.integer({ min: 0, max: 800 }),
    height: fc.integer({ min: 0, max: 800 }),
  });
  assertProperty(
    'total and deterministic',
    fc.property(fc.array(box, { maxLength: 30 }), (boxes) => {
      const nodes = boxes.map((b, id) => node(id, { rect: b }));
      const first = geometryViolations(snapshot(nodes));
      expect(geometryViolations(snapshot(nodes))).toEqual(first);
    })
  );
});
