import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../..', file), 'utf8');

const FIXED_STAGE = source(
  'game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
);
const SIDE_RAIL = source(
  'game-ui-client-ts/src/game-session-layout/side-rail.module.css'
);
const COMMAND_BAR = source(
  'game-ui-client-ts/src/game-session-layout/command-bar.module.css'
);
const TILE_BOARD = source(
  'game-board-ui-client-ts/src/tile-board/tile-board.module.css'
);

test('wide app-frame command bar horizontal centering applies to puzzle attempts too', () => {
  expect(COMMAND_BAR).not.toMatch(
    /:global\(\[data-component="AppFrame"\]\[data-mode="wide"\]\)\s*\[data-game-fixed="true"\]:not\(\[data-puzzle-attempt\]\)\s*\.commandBar\[data-layout="bar"\]/
  );
  expect(COMMAND_BAR).toMatch(
    /:global\(\[data-component="AppFrame"\]\[data-mode="wide"\]\)\s*\[data-game-fixed="true"\]:not\(\[data-space-session\] \[data-bottom-actions\]\)\s*\.commandBar\[data-layout="bar"\]\s*\{[^}]*flex-direction:\s*row;[^}]*justify-content:\s*safe center;/
  );
});

test('wide puzzle stages frame the board with clean inset spacing and filled tile boards carry card elevation', () => {
  expect(FIXED_STAGE).toMatch(
    /\.fixed\[data-puzzle-attempt\]\s+\[data-board-workspace="true"\]\s+\[data-game-board-content\]\s*\{[^}]*--board-fit-block-size:\s*max\(16rem,\s*100dvh - 9rem\);[^}]*padding-block:/
  );
  expect(TILE_BOARD).toMatch(
    /\.board\[data-size="fill"\]\s*\{[^}]*box-shadow:\s*var\(--ui-elev-inset\),\s*var\(--ui-elev-card\);/
  );
});

test('wide puzzle boards shrink to their own room instead of scrolling', () => {
  expect(SIDE_RAIL).toMatch(
    /\.railed\[data-puzzle-attempt\]\s+\[data-board-workspace="true"\]\s*>\s*\[data-game-board\]:not\([^{]*\)\s*\{[^}]*container:\s*puzzle-board-room\s*\/\s*size;[^}]*--board-fit-block-size:\s*max\(10rem,\s*100cqb - var\(--ui-space-3\) \* 2\);/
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
