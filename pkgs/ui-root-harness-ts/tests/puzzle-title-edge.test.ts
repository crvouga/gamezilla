import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: puzzle-title-off-breadcrumb
test("wide, a puzzle's board and sidebar start on their columns' edges", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/screen-layouts.module.css'
    ),
    'utf8'
  );
  const start = css.indexOf('@container puzzle-frame (min-width: 880px)');
  expect(start).toBeGreaterThan(-1);
  const wide = css.slice(start, css.indexOf('\n}', start));
  expect(wide).toMatch(/\.puzzle \{\s*display: contents;/);
  expect(wide).toMatch(/\.puzzle > \.title,[^{]*\{\s*grid-column: 2;/);
  expect(wide).toMatch(/\.puzzle > \.title \{\s*grid-row: 1;/);
  expect(wide).toMatch(
    /\.puzzle > \.well \{\s*grid-area: 1 \/ 1 \/ -1;[^}]*padding-inline: 0;/
  );
});
