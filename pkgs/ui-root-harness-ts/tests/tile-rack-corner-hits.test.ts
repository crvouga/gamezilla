import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../../ui-root-client-ts/src');

// regression: word-tiles-rack-corner-hit-gap — the sculpted rack took the
// 12px control radius, so a hit two pixels inside each corner of the tray
// fell outside its rounded edge and reached the parent (Word Tiles' narrow
// rack checks). The tray keeps the small radius, whose rounding stays
// within those two pixels.
test("the word rack's corners stay hit two pixels in", () => {
  const css = readFileSync(
    join(root, 'tile-rack/tile-rack.module.css'),
    'utf8'
  );
  const open = css.indexOf('{', css.indexOf('\n.rack {'));
  const rule = css.slice(open + 1, css.indexOf('}', open));
  const radius = /border-radius:\s*var\(--ui-radius-([a-z]+)\)/.exec(rule)?.[1];
  expect(radius).toBe('sm');
  const tokens = JSON.parse(
    readFileSync(
      join(
        import.meta.dirname,
        '../../ui-root-shared-ts/src/design-tokens.json'
      ),
      'utf8'
    )
  ) as {
    radius: { scale: Record<string, { $value: { value: number } }> };
  };
  const px = tokens.radius.scale['sm']?.$value.value ?? Number.NaN;
  // A corner point inset `d` on both axes lies on the rounding when
  // r (1 - 1/√2) = d; inside it for any smaller radius.
  expect(px * (1 - Math.SQRT1_2)).toBeLessThanOrEqual(2);
});
