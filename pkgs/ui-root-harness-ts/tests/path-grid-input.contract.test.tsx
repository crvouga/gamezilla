import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { PathGridBoard } from '@pkgs/game-board-ui-client-ts/path-grid-board';
import PathGridBoardExample from '@pkgs/game-board-ui-client-ts/path-grid-board/path-grid-board.example';
import {
  createPathGridPointer,
  pathGridClamp,
  pathGridSegment,
  pathGridSettle,
} from '@pkgs/game-board-ui-client-ts/path-grid-pointer';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { fireEvent } from '@solidjs/testing-library';
import fc from 'fast-check';
import { createSignal, flush } from 'solid-js';
import { renderUi as render } from './render';

test('pointer sample expansion stays in bounds and visits adjacent cells through the final sample', () => {
  assertProperty(
    'path-grid-segment',
    fc.property(
      fc.integer({ min: 2, max: 20 }),
      fc.integer({ min: 2, max: 20 }),
      fc.tuple(
        fc.integer({ min: 0, max: 999 }),
        fc.integer({ min: 0, max: 999 }),
        fc.integer({ min: 0, max: 999 }),
        fc.integer({ min: 0, max: 999 })
      ),
      (columns, rows, coordinates) => {
        const at = (n: number, count: number) =>
          0.125 + (n / 1000) * (count - 0.25);
        const from = {
          x: at(coordinates[0], columns),
          y: at(coordinates[1], rows),
        };
        const to = {
          x: at(coordinates[2], columns),
          y: at(coordinates[3], rows),
        };
        const origin = Math.floor(from.y) * columns + Math.floor(from.x);
        const route = [origin, ...pathGridSegment(from, to, { columns, rows })];
        expect(route.at(-1)).toBe(
          Math.floor(to.y) * columns + Math.floor(to.x)
        );
        expect(new Set(route).size).toBe(route.length);
        for (const [index, cell] of route.entries()) {
          expect(cell).toBeGreaterThanOrEqual(0);
          expect(cell).toBeLessThan(columns * rows);
          if (index === 0) continue;
          const previous = route[index - 1];
          if (previous === undefined) throw new Error('Missing preceding cell');
          expect(
            Math.abs((cell % columns) - (previous % columns)) +
              Math.abs(
                Math.floor(cell / columns) - Math.floor(previous / columns)
              )
          ).toBe(1);
        }
      }
    )
  );
});

function stubRootGeometry(root: HTMLElement, log: string[]) {
  root.setPointerCapture = (id) => log.push(`capture:${id}`);
  root.releasePointerCapture = (id) => log.push(`release:${id}`);
  root.getBoundingClientRect = () => ({
    x: 10,
    y: 20,
    left: 10,
    top: 20,
    right: 250,
    bottom: 180,
    width: 240,
    height: 160,
    toJSON: () => ({}),
  });
}

function fixture() {
  const log: string[] = [];
  const [disabled, setDisabled] = createSignal(false);
  const [connected, setConnected] = createSignal(false);
  const view = render(() => (
    <PathGridBoard
      columns={3}
      rows={2}
      label="Path grid"
      testId="path-grid"
      disabled={disabled()}
      endpoints={[
        { cell: 0, label: '1', tone: 'red', connected: connected() },
        { cell: 2, label: '1', tone: 'red', connected: connected() },
      ]}
      lines={[
        {
          id: 'one',
          tone: 'red',
          cells: connected() ? [0, 1, 2] : [0, 1],
          connected: connected(),
        },
      ]}
      cellLabel={(index) =>
        `Cell ${index}${index === 0 || index === 2 ? ', pair 1' : ''}${connected() ? ', connected' : ''}`
      }
      onActivate={(index) => log.push(`activate:${index}`)}
      onNavigate={(index) => log.push(`navigate:${index}`)}
      onCellKey={(key) => {
        if (key !== 'Escape') return false;
        log.push('escape');
        return true;
      }}
      onTraceStart={(index) => log.push(`start:${index}`)}
      onTraceMove={(index) => log.push(`move:${index}`)}
      onTraceEnd={() => log.push('end')}
      onTraceCancel={() => log.push('cancel')}
    />
  ));
  const root = view.getByRole('group', { name: 'Path grid' });
  stubRootGeometry(root, log);
  const pointer = (type: string, x: number, y: number, pointerId = 1) =>
    fireEvent(
      root,
      new PointerEvent(type, {
        clientX: 10 + x,
        clientY: 20 + y,
        pointerId,
        button: 0,
        isPrimary: true,
        bubbles: true,
        cancelable: true,
        pointerType: 'touch',
      })
    );
  return { view, root, log, pointer, setDisabled, setConnected };
}

test('one captured pointer expands fast drags; a different pointer and synthetic click do not duplicate them', () => {
  const f = fixture();
  f.pointer('pointerdown', 40, 40);
  f.pointer('pointermove', 200, 40, 2);
  f.pointer('pointerup', 200, 40);
  fireEvent.click(f.view.getByRole('button', { name: 'Cell 2, pair 1' }), {
    detail: 1,
  });
  expect(f.log).toEqual([
    'capture:1',
    'start:0',
    'move:1',
    'move:2',
    'release:1',
    'end',
  ]);
  f.view.unmount();
});

test('cancellation, lost capture and disabling discard the trace once without committing it', () => {
  const f = fixture();
  f.pointer('pointerdown', 40, 40);
  f.pointer('pointercancel', 120, 40);
  f.pointer('lostpointercapture', 120, 40);
  f.pointer('pointerup', 120, 40);
  expect(f.log).toEqual(['capture:1', 'start:0', 'release:1', 'cancel']);
  f.pointer('pointerdown', 40, 40);
  f.setDisabled(true);
  flush();
  f.pointer('pointerup', 200, 40);
  fireEvent.click(f.view.getByRole('button', { name: 'Cell 0, pair 1' }));
  expect(f.log).toEqual([
    'capture:1',
    'start:0',
    'release:1',
    'cancel',
    'capture:1',
    'start:0',
    'release:1',
    'cancel',
  ]);
  f.view.unmount();
});

test('keyboard focus is stable while paths update and disabled controls remain readable', () => {
  const f = fixture();
  const first = f.view.getByRole('button', { name: 'Cell 0, pair 1' });
  const last = f.view.getByRole('button', { name: 'Cell 5' });
  first.focus();
  fireEvent.keyDown(first, { key: 'End', ctrlKey: true });
  expect(document.activeElement).toBe(last);
  expect(f.log).toEqual(['navigate:5']);
  expect(last.tabIndex).toBe(0);
  expect(first.tabIndex).toBe(-1);
  fireEvent.click(last, { detail: 0 });
  fireEvent.keyDown(last, { key: 'Escape' });
  expect(f.log).toEqual(['navigate:5', 'activate:5', 'escape']);
  f.setConnected(true);
  flush();
  expect(f.view.getByRole('button', { name: 'Cell 5, connected' })).toBe(last);
  expect(document.activeElement).toBe(last);
  expect(
    f.root.querySelector('[data-path="one"]')?.getAttribute('points')
  ).toBe('50,50 150,50 250,50');
  expect(
    f.root.querySelector('[data-path="one"]')?.getAttribute('data-connected')
  ).toBe('true');
  f.setDisabled(true);
  flush();
  expect(first.getAttribute('aria-disabled')).toBe('true');
  expect(auditTree(f.root).map(formatFailure)).toEqual([]);
  f.view.unmount();
});

test('the explorer renders every path color and its disabled state', () => {
  const [disabled, setDisabled] = createSignal(false);
  const view = render(() => <PathGridBoardExample disabled={disabled()} />);
  const root = view.getByRole('group', { name: 'Labeled path colors' });
  const lines = [...root.querySelectorAll('polyline[data-path]')];
  expect(lines.length).toBe(6);
  const tones = new Set(lines.map((line) => line.getAttribute('data-tone')));
  expect(tones.size).toBe(6);
  setDisabled(true);
  flush();
  expect(root.querySelector('button')?.getAttribute('aria-disabled')).toBe(
    'true'
  );
  view.unmount();
});

// regression: numberlink-board-capped-at-small-cells
test('the board fills the box its container gives it, with no per-cell cap', () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/path-grid-board/path-grid-board.module.css'
    ),
    'utf8'
  );
  const board = css.slice(css.indexOf('.board {'));
  const rule = board.slice(0, board.indexOf('touch-action'));
  expect(rule).toMatch(/\n  width: 100%;/);
  expect(rule).toMatch(/margin-inline: auto;/);
  expect(rule).toMatch(
    /aspect-ratio: var\(--path-columns\) \/ var\(--path-rows\);/
  );
  expect(rule).not.toMatch(/\d+px\)/);
});

test('a captured stroke survives leaving the board: samples clamp to the nearest edge cell and release commits', () => {
  const f = fixture();
  f.pointer('pointerdown', 40, 40);
  f.pointer('pointermove', 600, 40);
  f.pointer('pointermove', 700, -300);
  f.pointer('pointerup', 700, -300);
  expect(f.log).toEqual([
    'capture:1',
    'start:0',
    'move:1',
    'move:2',
    'release:1',
    'end',
  ]);
  f.view.unmount();
});

test('a release outside the board still ends the stroke when the browser gave no capture', () => {
  const f = fixture();
  f.pointer('pointerdown', 40, 40);
  f.pointer('pointermove', 120, 40);
  document.dispatchEvent(
    new PointerEvent('pointerup', {
      pointerId: 1,
      clientX: 900,
      clientY: 900,
      bubbles: true,
      isPrimary: true,
    })
  );
  expect(f.log.at(-1)).toBe('end');
  f.view.unmount();
});

test('Escape anywhere cancels the stroke once, and the release afterwards commits nothing', () => {
  const f = fixture();
  f.pointer('pointerdown', 40, 40);
  f.pointer('pointermove', 120, 40);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  f.pointer('pointerup', 120, 40);
  expect(f.log).toEqual([
    'capture:1',
    'start:0',
    'move:1',
    'release:1',
    'cancel',
  ]);
  f.view.unmount();
});

test('settling a sample never leaves the grid and keeps a hand that grazes a border in its cell', () => {
  assertProperty(
    'path-grid-settle',
    fc.property(
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 1, max: 20 }),
      fc.tuple(
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        fc.double({ min: 0, max: 0.999, noNaN: true })
      ),
      (columns, rows, [x, y, fx, fy]) => {
        const grid = { columns, rows };
        const from = pathGridClamp({ x: fx * columns, y: fy * rows }, grid);
        const settled = pathGridSettle(from, { x, y }, grid);
        expect(settled.x).toBeGreaterThanOrEqual(0);
        expect(settled.y).toBeGreaterThanOrEqual(0);
        expect(settled.x).toBeLessThan(columns);
        expect(settled.y).toBeLessThan(rows);
        const route = pathGridSegment(from, settled, grid);
        let previous = Math.floor(from.y) * columns + Math.floor(from.x);
        for (const cell of route) {
          expect(
            Math.abs((cell % columns) - (previous % columns)) +
              Math.abs(
                Math.floor(cell / columns) - Math.floor(previous / columns)
              )
          ).toBe(1);
          previous = cell;
        }
        expect(previous).toBe(
          Math.floor(settled.y) * columns + Math.floor(settled.x)
        );
      }
    )
  );
  const grazing = pathGridSettle(
    { x: 1.5, y: 0.5 },
    { x: 2.1, y: 0.5 },
    {
      columns: 3,
      rows: 1,
    }
  );
  expect(Math.floor(grazing.x)).toBe(1);
});

// regression: puzzle-board-keys-need-a-click
test('an arrow pressed before the board has focus enters the board instead of being lost', () => {
  const f = fixture();
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  document.body.append(heading);
  heading.focus();
  fireEvent.keyDown(heading, { key: 'ArrowRight' });
  const first = f.view.getByRole('button', { name: 'Cell 0, pair 1' });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(
    f.view.getByRole('button', { name: 'Cell 1' })
  );
  const field = document.createElement('input');
  document.body.append(field);
  field.focus();
  fireEvent.keyDown(field, { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(field);
  f.setDisabled(true);
  flush();
  heading.focus();
  fireEvent.keyDown(heading, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(heading);
  heading.remove();
  field.remove();
  f.view.unmount();
});

// regression: path-grid-corner-overshoot
test('a diagonal stroke ending on a corner stops in the touched cell', () => {
  expect(
    pathGridSegment({ x: 1.5, y: 0.5 }, { x: 1, y: 1 }, { columns: 3, rows: 3 })
  ).toEqual([4]);
});

function denseTrace(hex: boolean) {
  const root = document.createElement('div');
  const pitch = 300 / (hex ? 20.5 : 20);
  const height = hex ? (pitch * (20 + 1 / 3) * Math.sqrt(3)) / 2 : 300;
  root.getBoundingClientRect = () => new DOMRect(0, 0, 300, height);
  const log: (number | string)[] = [];
  const pointer = createPathGridPointer(
    {
      columns: 20,
      rows: 20,
      label: 'Dense',
      testId: 'dense',
      endpoints: [],
      lines: [],
      cellLabel: String,
      terrain: {
        hex,
        bridges: new Set(),
        holes: new Set(),
        walls: [],
        portals: [],
      },
      onTraceStart: (i) => log.push(i),
      onTraceMove: (i) => log.push(i),
      onTraceEnd: () => log.push('end'),
      onTraceCancel: (reason) => log.push(reason),
    },
    () => root
  );
  const at = (col: number, dx: number, dy: number) =>
    new PointerEvent('pointermove', {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      pointerType: 'touch',
      clientX: (col + 0.5) * pitch + dx,
      clientY: (hex ? ((2 + 2 / 3) * Math.sqrt(3)) / 2 : 2.5) * pitch + dy,
    });
  return { pointer, at, log };
}

for (const hex of [false, true]) {
  const shape = hex ? 'hex' : 'square';
  test(`dense ${shape} short drags never become endpoint clears`, () => {
    const { pointer, at, log } = denseTrace(hex);
    pointer.down(at(0, 4, 1));
    pointer.up(at(1, -5, 1));
    expect(log).toEqual([40, 41, 'end']);
    pointer.down(at(0, 4, 1));
    pointer.up(at(0, 6, 0));
    expect(log.slice(-2)).toEqual([40, 'stationary']);
    pointer.down(at(0, 4, 1));
    pointer.up(at(1, -7, 0));
    expect(log.at(-1)).toBe('interrupted');
  });
  test(`dense ${shape} jitter and fast reversal stay on one row`, () => {
    const { pointer, at, log } = denseTrace(hex);
    pointer.down(at(0, -2, 4));
    for (let col = 1; col <= 19; col++)
      pointer.move(at(col, col % 2 ? 2 : -2, 4 + (col % 3)));
    pointer.up(at(0, 0, 5));
    const row = Array.from({ length: 20 }, (_, i) => 40 + i);
    expect(log).toEqual([...row, ...row.slice(0, -1).reverse(), 'end']);
  });
}
