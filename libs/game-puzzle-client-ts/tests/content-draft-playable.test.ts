import { expect, test } from 'bun:test';
import {
  contentDraftPlayable,
  contentDraftPreviewable,
  type DraftPlayableClient,
} from '@libs/puzzle-builder-client-ts/content-draft-playable';

const game: DraftPlayableClient = {
  authoring: { readable: (definition: string) => definition === 'board' },
};

test('a puzzle draft is playable only when the game can read its board', () => {
  expect(contentDraftPlayable(game, 'board')).toBe(true);
  expect(contentDraftPlayable(game, 'not a board')).toBe(false);
});

test('a game without readable() leaves every draft playable', () => {
  const plain: DraftPlayableClient = { authoring: {} };
  expect(contentDraftPlayable(plain, 'anything')).toBe(true);
});

// regression: builder-preview-locked-for-game-preview
test('a game with its own Preview previews a draft it cannot yet play', () => {
  const drawn: DraftPlayableClient = {
    ...game,
    Preview: () => null,
  };
  expect(contentDraftPreviewable(drawn, 'not a board')).toBe(true);
});

test('a game previewing through its player waits until the draft is playable', () => {
  expect(contentDraftPreviewable(game, 'not a board')).toBe(false);
  expect(contentDraftPreviewable(game, 'board')).toBe(true);
});
