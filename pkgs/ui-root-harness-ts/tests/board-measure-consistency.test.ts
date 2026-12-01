import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const UI_SOURCE_ROOTS = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => join(import.meta.dirname, '../../' + name + '/src'));
const uiPath = (file: string): string =>
  UI_SOURCE_ROOTS.map((dir) => join(dir, file)).find((path) =>
    existsSync(path)
  ) ?? join(UI_SOURCE_ROOTS[0] ?? '', file);

function clampAfter(css: string, from: string, property: string): string {
  const start = css.indexOf(property, css.indexOf(from));
  const open = css.indexOf('clamp(', start);
  let depth = 0;
  for (let at = open; at < css.length; at++) {
    if (css[at] === '(') depth++;
    if (css[at] === ')') depth--;
    if (depth === 0) return css.slice(open, at + 1).replace(/\s+/g, ' ');
  }
  throw new Error(`no clamp for ${property}`);
}

// regression: board-measure-mismatch
test("a square puzzle board takes a game board's measure", () => {
  const game = readFileSync(uiPath('game-ui.module.css'), 'utf8');
  const puzzle = readFileSync(uiPath('screen-layouts.module.css'), 'utf8');
  const gameMeasure = clampAfter(
    game,
    '@container game-column (min-width: 880px)',
    '--game-board-measure'
  );
  const puzzleMeasure = clampAfter(
    puzzle,
    '.puzzle[data-square="true"]',
    '--puzzle-board-block'
  );
  const normalise = (measure: string) =>
    measure.replace(
      'var(--game-board-chrome-block, 284px)',
      'var(--game-board-chrome-block)'
    );
  expect(normalise(puzzleMeasure)).toBe(normalise(gameMeasure));
  expect(game).toContain('--game-board-chrome-block: 284px;');
});
