import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../..', file), 'utf8');

const FIXED_STAGE = source(
  'game-ui-client-ts/src/game-session-layout/fixed-stage.module.css'
);
const COMMAND_BAR = source(
  'game-ui-client-ts/src/game-session-layout/command-bar.module.css'
);
const TILE_BOARD = source(
  'game-board-ui-client-ts/src/tile-board/tile-board.module.css'
);

test('wide puzzle attempts keep commands in the bottom bar below the board instead of a top-aligned sidebar', () => {
  expect(FIXED_STAGE).not.toMatch(
    /\.fixed\[data-puzzle-attempt\]\s*\{[^}]*grid-template-columns:/
  );
  expect(FIXED_STAGE).not.toMatch(
    /\.fixed\[data-puzzle-attempt\][\s\S]*?& > \.commands\s*\{[^}]*grid-column:\s*2;/
  );
  expect(FIXED_STAGE).not.toMatch(
    /\.fixed\[data-puzzle-attempt\][\s\S]*?& > \.commands\s*\{[^}]*align-self:\s*start;/
  );
});

test('wide app-frame command bar horizontal centering applies to puzzle attempts too', () => {
  expect(COMMAND_BAR).not.toMatch(
    /:global\(\[data-component="AppFrame"\]\[data-mode="wide"\]\)\s*\[data-game-fixed="true"\]:not\(\[data-puzzle-attempt\]\)\s*\.commandBar\[data-layout="bar"\]/
  );
  expect(COMMAND_BAR).toMatch(
    /:global\(\[data-component="AppFrame"\]\[data-mode="wide"\]\)\s*\[data-game-fixed="true"\]\s+\.commandBar\[data-layout="bar"\]\s*\{[^}]*flex-direction:\s*row;[^}]*justify-content:\s*safe center;/
  );
});

test('wide puzzle stages frame the board with clean inset spacing and filled tile boards carry card elevation', () => {
  expect(FIXED_STAGE).toMatch(
    /\.fixed\[data-puzzle-attempt\]\s+\[data-board-workspace="true"\]\s+\[data-game-board-content\]\s*\{[^}]*--board-fit-block-size:\s*max\(16rem,\s*100dvh - 21rem\);[^}]*padding-block:/
  );
  expect(TILE_BOARD).toMatch(
    /\.board\[data-size="fill"\]\s*\{[^}]*box-shadow:\s*var\(--ui-elev-inset\),\s*var\(--ui-elev-card\);/
  );
});

test('the bottom command bar keeps its surface and border when a result dialog opens', () => {
  expect(FIXED_STAGE).not.toMatch(
    /\.commands\[data-empty="true"\]\s*\{[^}]*background:\s*transparent;/
  );
  expect(FIXED_STAGE).not.toMatch(
    /\.commands\[data-empty="true"\]\s*\{[^}]*border-color:\s*transparent;/
  );
});
