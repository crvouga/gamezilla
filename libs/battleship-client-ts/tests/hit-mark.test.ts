import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const UI_SOURCE_ROOTS = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => join(import.meta.dirname, '../../../pkgs/' + name + '/src'));
const uiPath = (file: string): string =>
  UI_SOURCE_ROOTS.map((dir) => join(dir, file)).find((path) =>
    existsSync(path)
  ) ?? join(UI_SOURCE_ROOTS[0] ?? '', file);
const read = (file: string): string => readFileSync(uiPath(file), 'utf8');

function rule(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
}

// regression: battleship-hit-faint-light
test('a Battleship hit is a solid mark in both themes', () => {
  const css = read('cell-grid-board/cell-grid-board.module.css');
  const own = read('cell-grid-board/cell-grid-board-battleship.module.css');
  const hit = rule(
    own,
    '.board[data-board-theme="battleship"] .cell[data-tone="alert"] .glyph'
  );
  const legendHit = rule(own, '.legendMark[data-tone="alert"]');
  for (const face of [hit, legendHit]) {
    expect(face).toMatch(
      /background:\s*(?:var\(--ui-finish-[a-z-]+\)\s+)?var\(--ui-color-game-battleship-one\);/
    );
    expect(face).toMatch(/color:\s*var\(--ui-color-game-battleship-canvas\);/);
    expect(face).not.toContain('destructive-surface');
  }
  expect(rule(css, '.cell[data-outlined="true"]')).toMatch(
    /border-width:\s*3px;/
  );
});

// regression: battleship-sunk-and-latest-shot-look-alike
test('sunk is its own fill and the latest shot never wears the sunk ink', () => {
  const own = read('cell-grid-board/cell-grid-board-battleship.module.css');
  const sunk = rule(
    own,
    '.board[data-board-theme="battleship"][data-battleship-surface]\n  .cell[data-tone="critical"]'
  );
  expect(sunk).toMatch(
    /background:\s*var\(--ui-color-game-battleship-refusal\)/
  );
  expect(sunk).toMatch(
    /border-color:\s*var\(--ui-color-game-battleship-one\);/
  );
  const wreck = rule(
    own,
    '.board[data-board-theme="battleship"] .cell[data-tone="critical"] .glyph'
  );
  expect(wreck).toContain('background: var(--ui-color-game-battleship-canvas)');
  expect(wreck).toContain('color: var(--ui-color-game-battleship-one)');
  const latest = rule(
    own,
    '.board[data-board-theme="battleship"] .cell[data-emphasis="recent"]'
  );
  expect(latest).toMatch(
    /outline:\s*2px solid var\(--ui-color-game-battleship-two\);/
  );
  expect(latest).not.toContain('--ui-color-game-battleship-one');
});

// regression: battleship-focus-looks-like-selection
test('keyboard focus on a Battleship cell is its own inset ink ring', () => {
  const own = read('cell-grid-board/cell-grid-board-battleship.module.css');
  const focus = rule(
    own,
    '.board[data-board-theme="battleship"] .cell:focus-visible'
  );
  expect(focus).toMatch(
    /inset 0 0 0 var\(--ui-ring-focus\) var\(--ui-color-game-battleship-ink\)/
  );
  expect(focus).toMatch(
    /inset 0 0 0 var\(--ui-ring-band\) var\(--ui-color-game-battleship-canvas\)/
  );
  expect(focus).not.toContain('outline');
  expect(focus).not.toContain('--color-tint');
  expect(
    rule(
      own,
      '.board[data-board-theme="battleship"]\n  .cell[data-emphasis="none"]:focus-visible'
    )
  ).toMatch(/outline:\s*none;/);
});

// regression: battleship-focus-lost-on-ship-cells
test('keyboard focus wears its ink at the cell edge, the gap inside it', () => {
  const own = read('cell-grid-board/cell-grid-board-battleship.module.css');
  const focus = rule(
    own,
    '.board[data-board-theme="battleship"] .cell:focus-visible'
  );
  const ink = focus.indexOf('var(--ui-color-game-battleship-ink)');
  const gap = focus.indexOf('var(--ui-color-game-battleship-canvas)');
  expect(ink).toBeGreaterThan(-1);
  expect(gap).toBeGreaterThan(ink);
});

// regression: battleship-board-small-wide
test('wide, the Battleship board leaves only the room its switch and key take', () => {
  const css = read('game-ui.module.css');
  const paired = css.slice(css.indexOf('.stage [data-paired-panels]'));
  expect(paired).toMatch(
    /--game-board-chrome-block: calc\(328px \+ 2 \* var\(--ui-space-12\)\);/
  );
});
