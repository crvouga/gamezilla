import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const UI_SOURCE_ROOTS = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => join(import.meta.dirname, '../../' + name + '/src'));
const uiPath = (file: string): string =>
  UI_SOURCE_ROOTS.map((dir) => join(dir, file)).find((path) =>
    existsSync(path)
  ) ?? join(UI_SOURCE_ROOTS[0] ?? '', file);

const RELATED = [
  ['card-table/card-table.stories.tsx', 'product-cardtable', ['states']],
  [
    'cell-grid-board/board-boundary-contrast.stories.tsx',
    'games-cellgridboard-boundary-contrast',
    ['open-water'],
  ],
  [
    'cell-grid-board/cell-grid-board.stories.tsx',
    'product-cellgridboard',
    ['states'],
  ],
  [
    'paddle-court/paddle-court.stories.tsx',
    'components-inputs-paddlecourt',
    ['states'],
  ],
  [
    'trail-arena/trail-arena.stories.tsx',
    'components-inputs-trailarena',
    ['states'],
  ],
  [
    'word-tile-board/word-tile-board.stories.tsx',
    'product-wordtileboard',
    ['states', 'enlarged-placement'],
  ],
] as const;

// regression: storybook-related-board-desktop-unowned
test('related board components are opened at desktop width beside the phone one', () => {
  for (const [stories, , names] of RELATED) {
    const file = uiPath(stories);
    const source = readFileSync(file, 'utf8');
    expect(source.match(/tags: \['viewport-responsive'\]/g)?.length).toBe(
      names.length
    );
  }
});
