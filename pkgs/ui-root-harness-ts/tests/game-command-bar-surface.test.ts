import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../..', file), 'utf8');

const FIXED_STAGE = source(
  'game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
);
const BAR_SURFACE = source(
  'ui-root-client-ts/src/app-bar/bar-surface.module.css'
);
const SPACE_SHELL = source(
  'space-ui-client-ts/src/space-shell/space-shell.module.css'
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

test('bottom game command bar matches the floating accent BarSurface finish of the top space bar', () => {
  const barSurface = ruleBody(BAR_SURFACE, '.surface {');
  const barShape = ruleBody(BAR_SURFACE, '.surface[data-shape="bar"] {');
  const barAccent = ruleBody(BAR_SURFACE, '.surface[data-accent] {');
  const commands = ruleBody(FIXED_STAGE, '\n.commands {');

  expect(barSurface).toContain('box-shadow: var(--ui-elev-bar);');
  expect(barShape).toContain('border-radius: var(--ui-radius-bar);');
  expect(barAccent).toContain(
    'background-color: var(--ui-color-surface-elevated);'
  );
  expect(barAccent).toContain('background-image: var(--ui-finish-bar-accent);');

  expect(commands).toContain('border-radius: var(--ui-radius-bar);');
  expect(commands).toContain(
    'background-color: var(--ui-color-surface-elevated);'
  );
  expect(commands).toContain('background-image: var(--ui-finish-bar-accent);');
  expect(commands).toContain('box-shadow: var(--ui-elev-bar);');
  expect(commands).not.toContain('border-radius: 0;');
  expect(commands).not.toContain('box-shadow: none;');
  expect(commands).not.toContain('border-block-start:');
  expect(commands).not.toContain('margin: 0;');
});

test('wide bottom command bar matches the top bar height and symmetric padding without shadow clipping', () => {
  const wideCommands = ruleBody(
    FIXED_STAGE,
    ':global([data-component="AppFrame"][data-mode="wide"]) .commands {'
  );
  expect(wideCommands).toContain('min-height: var(--ui-bar-height);');
  expect(wideCommands).toContain(
    'margin: var(--ui-space-sm) var(--ui-space-none) var(--ui-space-none);'
  );
  expect(wideCommands).toContain(
    'padding: var(--ui-space-xs) var(--ui-space-sm);'
  );

  const fixedScroll = ruleBody(
    FIXED_STAGE,
    ':has(> [data-component="ScrollViewContent"] > [data-game-column] > .fixed) {'
  );
  expect(fixedScroll).toContain('overflow: visible;');

  const fixedShellStage = ruleBody(
    SPACE_SHELL,
    '.stage[data-scroll="fixed"]:has([data-bar]) {'
  );
  expect(fixedShellStage).toContain('overflow: visible;');
});
