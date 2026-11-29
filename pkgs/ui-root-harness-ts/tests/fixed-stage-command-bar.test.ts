import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: short-landscape-command-bar-shifts-board — on a short
// landscape phone (844x390) the command bar's least height was 52px, one
// pixel under a 44px command with the bar's padding and rule, so a stage
// with a full-height command drew the bar at 53px and a finished game's
// result at 52px: the board above moved a pixel as the game ended. The
// least height is now exactly one full-height command's.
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
