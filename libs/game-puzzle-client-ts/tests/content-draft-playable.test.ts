import { expect, test } from 'bun:test';
import {
  contentDraftPlayable,
  contentDraftPreviewable,
  type DraftPlayableClient,
} from '@libs/game-puzzle-client-ts/content-draft-playable';

const game: DraftPlayableClient = {
  authoring: { readable: (definition: string) => definition === 'board' },
};

// regression: builder-pack-preview-locked-by-puzzle-readable
test("a pack draft stays playable though its definition is not a game's board", () => {
  expect(contentDraftPlayable(game, 'pack', '["river","valley"]')).toBe(true);
});

test('a puzzle draft is playable only when the game can read its board', () => {
  expect(contentDraftPlayable(game, 'puzzle', 'board')).toBe(true);
  expect(contentDraftPlayable(game, 'puzzle', 'not a board')).toBe(false);
});

test('a game without readable() leaves every draft playable', () => {
  const plain: DraftPlayableClient = { authoring: {} };
  expect(contentDraftPlayable(plain, 'puzzle', 'anything')).toBe(true);
});

// regression: builder-preview-locked-for-game-preview
test('a game with its own Preview previews a draft it cannot yet play', () => {
  const drawn: DraftPlayableClient = {
    ...game,
    Preview: () => null,
  };
  expect(contentDraftPreviewable(drawn, 'puzzle', 'not a board')).toBe(true);
});

test('a game previewing through its player waits until the draft is playable', () => {
  expect(contentDraftPreviewable(game, 'puzzle', 'not a board')).toBe(false);
  expect(contentDraftPreviewable(game, 'puzzle', 'board')).toBe(true);
});
