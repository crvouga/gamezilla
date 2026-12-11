import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(
    join(import.meta.dirname, '../../game-ui-client-ts/src', file),
    'utf8'
  );

const COLUMNS =
  'grid-template-columns: minmax(0, 1fr) clamp(18rem, 30cqi, 24rem);';

// regression: board-measure-mismatch
test("a square puzzle board takes a game board's measure", () => {
  expect(
    source('game-session-layout/game-session-layout.module.css')
  ).toContain(COLUMNS);
  expect(source('puzzle-screen/puzzle-screen.module.css')).toContain(COLUMNS);
});
