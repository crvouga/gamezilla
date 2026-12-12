import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(
  join(
    import.meta.dirname,
    '../../ui-root-client-ts/src/app-bar/bar-surface.module.css'
  ),
  'utf8'
);

// regression: app-bar-packed-left-on-desktop
test('the app bar spreads brand, navigation and account across the full column', () => {
  expect(css).not.toMatch(/\.surface\b/);
  const open = css.indexOf('{', css.indexOf('.bar[data-component="AppBar"] {'));
  const rule = css.slice(open + 1, css.indexOf('}', open)).replace(/\s+/g, ' ');
  expect(rule).toContain('display: grid;');
  expect(rule).toContain(
    'grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);'
  );
});
