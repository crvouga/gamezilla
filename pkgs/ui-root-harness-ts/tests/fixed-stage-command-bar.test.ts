import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: short-landscape-command-bar-shifts-board
test("a short screen's command bar is never shorter than a full-height command", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
    ),
    'utf8'
  );
  const baseOpen = css.indexOf('{', css.indexOf('.commands {'));
  const baseRule = css.slice(baseOpen + 1, css.indexOf('}', baseOpen));
  expect(baseRule.replace(/\s+/g, ' ')).toContain(
    'padding: var(--ui-space-xs) calc(var(--ui-space-sm) + env(safe-area-inset-right, 0px))'
  );
  expect(baseRule.replace(/\s+/g, ' ')).toContain(
    'min-height: calc( var(--game-command-height) + var(--game-command-extra, 0px) + 2 * var(--ui-space-xs) );'
  );
  const short = css.slice(css.indexOf('@media (max-height: 560px)'));
  const open = short.indexOf('{', short.indexOf('  .commands {'));
  const rule = short.slice(open + 1, short.indexOf('}', open));
  expect(rule.replace(/\s+/g, ' ')).toContain(
    '--game-command-height: var(--ui-control-size-md);'
  );
});
