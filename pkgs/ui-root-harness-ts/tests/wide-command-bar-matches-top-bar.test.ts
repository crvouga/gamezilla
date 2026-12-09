import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string): string =>
  readFileSync(join(import.meta.dirname, path), 'utf8');

test('on a wide screen the bottom command bar is the same floating bar surface as the top bar', () => {
  const top = read(
    '../../ui-root-client-ts/src/app-bar/bar-surface.module.css'
  ).replace(/\s+/g, ' ');
  expect(top).toContain('box-shadow: var(--ui-elev-bar)');
  expect(top).toContain('border-radius: var(--ui-radius-bar)');
  const css = read(
    '../../game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
  );
  const start = css.indexOf(
    ':global([data-component="AppFrame"][data-mode="wide"]) .commands {'
  );
  expect(start).toBeGreaterThan(-1);
  const rule = css.slice(start, css.indexOf('\n}', start)).replace(/\s+/g, ' ');
  expect(rule).toContain('box-shadow: var(--ui-elev-bar);');
  expect(rule).toContain('border-radius: var(--ui-radius-bar);');
  expect(rule).toContain('border-block-start: 0;');
  expect(rule).toContain('background-color: var(--ui-color-surface);');
});
