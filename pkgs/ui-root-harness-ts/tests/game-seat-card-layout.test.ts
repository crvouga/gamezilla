import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: setup-seat-controls-differ-by-size
test("a compact seat's controls start at its row's edge on every size", () => {
  const css = readFileSync(
    join(import.meta.dirname, '../../ui-root-client-ts/src/game-ui.module.css'),
    'utf8'
  );
  expect(css).toMatch(/\.playerBelow \{[^}]*padding-inline-start:\s*0;[^}]*\}/);
  const rules = css.match(/[^{}]*\.playerBelow[^{]*\{[^}]*\}/g) ?? [];
  for (const rule of rules) {
    expect(rule).not.toMatch(/padding-inline-start:\s*calc/);
  }
  expect(css).not.toContain('@container seat-card');
});
