import { expect, test } from 'bun:test';
import {
  openContentPlace,
  openLibraryEntry,
} from '@libs/game-puzzle-harness-ts/content-screen-places';
import { contentWait } from '@libs/game-puzzle-harness-ts/content-sync';
import { contentSystem } from '@libs/game-puzzle-harness-ts/content-system';
import { mountContentExample } from '@libs/game-puzzle-harness-ts/mount-content-example';
import {
  arrangePackDraft,
  arrangePackPuzzle,
} from '@libs/game-puzzle-harness-ts/pack-actions';
import { fireEvent } from '@solidjs/testing-library';

test('a pack row menu stays open while an add is saved', async () => {
  await using run = await contentSystem.run({ seed: 'pack-menu-during-add' });
  await run.apply(arrangePackDraft, {
    title: 'Rivers',
    titles: ['River', 'Valley'],
  });
  await run.apply(arrangePackPuzzle, 'Brook');
  await run.read(async (s) => {
    const packId = s.documents.get('Rivers');
    const valley = s.documents.get('Valley');
    const brook = s.publishedDrafts.get('Brook');
    if (packId === undefined || valley === undefined || brook === undefined)
      throw new Error('Missing pack fixtures');
    const view = await mountContentExample(s, 'alice:phone');
    const wait = contentWait(s);
    try {
      await openLibraryEntry(wait, view, `content-draft-${packId}`);
      await openContentPlace(wait, view, 'board');
      const add = view.getByTestId(`content-add-puzzle-${brook.draftId}`);
      const menu = view
        .getByTestId(`content-pack-item-${valley}`)
        .querySelector('[data-testid="content-pack-menu"]');
      if (!(menu instanceof HTMLButtonElement))
        throw new Error('Missing row menu');
      fireEvent.click(add);
      fireEvent.click(menu);
      expect(menu.getAttribute('aria-expanded')).toBe('true');
      await wait(
        () =>
          view.queryByTestId(`content-pack-item-${brook.documentId}`) !== null
      );
      expect(menu.isConnected).toBe(true);
      expect(menu.getAttribute('aria-expanded')).toBe('true');
      const up = view.getByTestId('content-pack-up');
      await wait(() => !up.hasAttribute('disabled'));
      fireEvent.click(up);
      await wait(
        () =>
          view.getByTestId(`content-pack-position-${valley}`).textContent ===
          '1'
      );
    } finally {
      view.unmount();
    }
  });
});
