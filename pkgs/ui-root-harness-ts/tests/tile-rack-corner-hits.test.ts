import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../../ui-root-client-ts/src');

// regression: word-tiles-rack-corner-hit-gap — the sculpted rack took the
// 12px control radius, so a hit two pixels inside each corner of the tray
// fell outside its rounded edge and reached the parent (Word Tiles' narrow
// rack checks). The rack's own box stays square, so its corners keep every
// hit; the rounded tray is paint behind the tiles that takes no input.
test("the word rack's corners stay hit two pixels in", () => {
  const css = readFileSync(
    join(root, 'tile-rack/tile-rack.module.css'),
    'utf8'
  );
  const ruleOf = (selector: string) => {
    const open = css.indexOf('{', css.indexOf(`\n${selector} {`));
    return css.slice(open + 1, css.indexOf('}', open));
  };
  expect(ruleOf('.rack')).not.toMatch(/border-radius/);
  const tray = ruleOf('.rack::before');
  expect(tray).toMatch(/border-radius:\s*var\(--ui-radius-sm\)/);
  expect(tray).toMatch(/pointer-events:\s*none/);
});
