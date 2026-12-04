import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

// regression: storybook-parent-directory-glob-indexing
test('the public Storybook index includes stories from both owning harnesses', () => {
  const index: unknown = JSON.parse(
    readFileSync(
      new URL('../.cache/storybook/index.json', import.meta.url),
      'utf8'
    )
  );
  expect(importPathOf(index, 'components-inputs-actionbar--states')).toContain(
    'action-bar.stories.tsx'
  );
  expect(importPathOf(index, 'product-chessboard--initial')).toContain(
    'chess-board.stories.tsx'
  );
});

function importPathOf(index: unknown, storyId: string): unknown {
  const entries = isRecord(index) ? index['entries'] : undefined;
  const entry = isRecord(entries) ? entries[storyId] : undefined;
  return isRecord(entry) ? entry['importPath'] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
