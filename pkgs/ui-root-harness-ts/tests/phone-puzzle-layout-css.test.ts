import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../..', file), 'utf8');

const FIXED_STAGE = source(
  'game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
);
const PUZZLE_SCREEN = source(
  'game-ui-client-ts/src/puzzle-screen/puzzle-screen.module.css'
);
const PATH_GRID = source(
  'game-board-ui-client-ts/src/path-grid-board/path-grid-board.module.css'
);

function ruleAfter(css: string, marker: string, selector: string): string {
  const from = css.indexOf(marker);
  if (from < 0) throw new Error(`no block ${marker}`);
  const start = css.indexOf(`${selector} {`, from);
  if (start < 0) throw new Error(`no rule ${selector} after ${marker}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open)).replace(/\s+/g, ' ');
}

const HEADING = '[data-game-column]:has(> .fixed) > [data-game-heading]';

// regression: game-heading-clips-title-and-badge
test('a game heading grows to hold a wrapped title and its facts instead of clipping them', () => {
  const heading = ruleAfter(FIXED_STAGE, HEADING, HEADING);
  expect(heading).toContain('min-height: 40px;');
  expect(heading).toContain('flex-wrap: wrap;');
  expect(heading).not.toMatch(/(?:^|[;\s])height:/);
  const short = ruleAfter(FIXED_STAGE, '@media (max-height: 560px)', HEADING);
  expect(short).toContain('min-height: 28px;');
  expect(short).not.toMatch(/(?:^|[;\s])height:/);
});

// regression: puzzle-commands-clip-labels-on-phones
test('a phone puzzle command bar wraps its commands rather than cutting their labels', () => {
  const narrow = '@container game-column (max-width: 30rem)';
  const row = ruleAfter(
    FIXED_STAGE,
    narrow,
    '.fixed[data-puzzle-attempt] .commands > *'
  );
  expect(row).toContain('flex-wrap: wrap;');
  const button = ruleAfter(
    FIXED_STAGE,
    narrow,
    '.fixed[data-puzzle-attempt] .commands button'
  );
  expect(button).toContain('min-width: max-content;');
});

// regression: solved-card-under-board-pins
test('a path board keeps its pins and cables inside its own layer, under any card over it', () => {
  expect(PATH_GRID).toMatch(/\.board \{[^}]*isolation: isolate;/);
});

// regression: puzzle-actions-below-the-fold
test('a phone puzzle keeps its actions docked in view while the board scrolls', () => {
  const portrait = '@media (orientation: portrait)';
  const dock = ruleAfter(
    PUZZLE_SCREEN,
    portrait,
    '.workspace[data-board-sizing="width"] > .dock[data-sticky="true"]'
  );
  expect(dock).toContain('position: sticky;');
  expect(dock).toContain('bottom: 0;');
  const short = ruleAfter(
    PUZZLE_SCREEN,
    '@media (max-height: 700px)',
    '.workspace[data-board-sizing="width"] > .dock[data-sticky="true"]'
  );
  expect(short).toContain('position: sticky;');
});

test('the warehouse board keeps its controls beneath the puzzle result overlay', () => {
  const warehouse = source('sokoban-board-client-ts/src/warehouse.module.css');
  expect(warehouse).toMatch(
    /\[data-board-theme="warehouse"\]\[data-size\] \{[^}]*isolation: isolate;/
  );
});
