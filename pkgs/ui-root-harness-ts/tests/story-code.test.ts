import { expect, test } from 'bun:test';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { loadStoryCode } from '../storybook/story-code';

// regression: storybook-deferred-boards-not-loaded
test('a story waits for the boards the opening deferred', async () => {
  const board = deferredModule(() => Promise.resolve({ name: 'HeartsBoard' }));
  expect(board.peek()).toBeUndefined();
  await loadStoryCode();
  expect(board.peek()).toEqual({ name: 'HeartsBoard' });
});
