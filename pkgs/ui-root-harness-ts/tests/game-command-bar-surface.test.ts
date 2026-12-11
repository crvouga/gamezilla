import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../..', file), 'utf8');

const FIXED_STAGE = source(
  'game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
);
const BAR = source('ui-root-client-ts/src/app-bar/bar-surface.module.css');
const LOBBY = source('game-ui-client-ts/src/game-lobby/game-lobby.module.css');
const PUZZLE = source(
  'game-ui-client-ts/src/puzzle-screen/puzzle-screen.module.css'
);

function ruleBody(css: string, header: string): string {
  const start = css.indexOf(header);
  if (start < 0) throw new Error(`Missing rule ${header}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`Unclosed rule ${header}`);
}

const SURFACE =
  /box-shadow:|border-radius:|border(?:-[a-z-]+)?:|background-image:|--ui-color-surface/;

test('top and bottom bars lie flat on the page', () => {
  const bars = [
    ruleBody(BAR, '.bar {'),
    ruleBody(FIXED_STAGE, '\n.commands {'),
    ruleBody(LOBBY, '\n.dock {'),
    ruleBody(PUZZLE, '\n.dock {'),
  ];
  for (const bar of bars) expect(bar).not.toMatch(SURFACE);
});
