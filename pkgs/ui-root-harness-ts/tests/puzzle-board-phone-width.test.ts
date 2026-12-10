import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: puzzle-board-shrunk-on-phone
test("a phone's width-sized puzzle board spans the column; only a tablet's is capped by the window height", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/screen-layouts.module.css'
    ),
    'utf8'
  );
  const cap = css.indexOf('calc(100dvh - 380px)');
  expect(cap).toBeGreaterThan(-1);
  const query = css.slice(css.lastIndexOf('@container', cap), cap);
  expect(query).toStartWith(
    '@container puzzle-frame (min-width: 480px) and (width < 880px) {\n  .puzzle[data-board-sizing="width"] > .well > .board {'
  );
});
