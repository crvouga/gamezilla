import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../..', file), 'utf8');

const FIXED_STAGE = source(
  'game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
);
const SIDEBAR = source(
  'game-ui-client-ts/src/game-session-layout/game-session-layout.module.css'
);
const TILE_BOARD = source(
  'game-board-ui-client-ts/src/tile-board/tile-board.module.css'
);

test('wide, the board fills the left column and everything else the right sidebar', () => {
  expect(SIDEBAR).toMatch(
    /> \[data-game-board\] \{[^}]*grid-area: 1 \/ 1 \/ -1 \/ 2;/
  );
  expect(SIDEBAR).toMatch(
    /> \[data-game-slot="controls"\] \{[^}]*grid-area: commands \/ 2;/
  );
});

test('a filled tile board carries card elevation', () => {
  expect(TILE_BOARD).toMatch(
    /\.board\[data-size="fill"\]\s*\{[^}]*box-shadow:\s*var\(--ui-elev-inset\),\s*var\(--ui-elev-card\);/
  );
});

test('the bottom command bar stays in view when a result dialog opens', () => {
  expect(FIXED_STAGE).not.toMatch(
    /\.commands\[data-empty="true"\]\s*\{[^}]*background:\s*transparent;/
  );
  expect(FIXED_STAGE).not.toMatch(
    /\.commands\[data-empty="true"\]\s*\{[^}]*border-color:\s*transparent;/
  );
});
