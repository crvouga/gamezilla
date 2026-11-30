import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: short-landscape-command-bar-shifts-board
test("a short screen's command bar is never shorter than a full-height command", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/game-session-layout/fixed-stage.module.css'
    ),
    'utf8'
  );
  const short = css.slice(css.indexOf('@media (max-height: 560px)'));
  const open = short.indexOf('{', short.indexOf('  .commands {'));
  const rule = short.slice(open + 1, short.indexOf('}', open));
  expect(rule.replace(/\s+/g, ' ')).toContain(
    'min-height: calc( var(--ui-control-size-md) + var(--ui-space-1) * 2 + var(--ui-space-hairline) + env(safe-area-inset-bottom, 0px) );'
  );
});
