import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: puzzle-attempt-title-hidden-on-phone
test('a phone never hides a heading title, a puzzle name included', () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/game-screen/game-screen.module.css'
    ),
    'utf8'
  );
  const phone = css.slice(
    css.indexOf('@container game-column (max-width: 879px)')
  );
  expect(phone).not.toContain('clip:');
  expect(phone).toMatch(/\.headingTitle h1\s*\{[^}]*font-size:/);
});
