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
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { fireEvent } from '@solidjs/testing-library';

test('the Move menu stays open while another puzzle is saved to the pack', async () => {
  await using run = await contentSystem.run({ seed: 'pack-menu-during-add' });
  await run.apply(arrangePackDraft, {
    title: 'Rivers',
    titles: ['River', 'Valley'],
  });
  await run.apply(arrangePackPuzzle, 'Stream');
  await run.apply(
    defineAction({
      name: 'movePuzzleWhilePackChanges',
      act: async (s) => {
        const packId = s.documents.get('Rivers');
        const valleyId = s.documents.get('Valley');
        const stream = s.publishedDrafts.get('Stream');
        if (
          packId === undefined ||
          valleyId === undefined ||
          stream === undefined
        )
          throw new Error('Missing pack fixtures');

        const view = await mountContentExample(s, 'alice:phone');
        const wait = contentWait(s);
        try {
          await openLibraryEntry(wait, view, `content-draft-${packId}`);
          await openContentPlace(wait, view, 'board');
          const add = view.getByTestId(`content-add-puzzle-${stream.draftId}`);
          const row = view.getByTestId(`content-pack-item-${valleyId}`);
          const menu = row.querySelector(
            'button[data-testid="content-pack-menu"]'
          );
          if (menu === null) throw new Error('Missing Move menu');

          fireEvent.click(add);
          fireEvent.click(menu);
          expect(menu.getAttribute('aria-expanded')).toBe('true');
          await wait(
            () =>
              view.queryByTestId(`content-pack-item-${stream.documentId}`) !==
              null
          );
          const up = view.queryByTestId('content-pack-up');
          if (!(up instanceof HTMLButtonElement))
            throw new Error('Missing Move up');
          await wait(() => !up.disabled);
          fireEvent.click(up);
          await wait(
            () =>
              view.queryByTestId(`content-pack-position-${valleyId}`)
                ?.textContent === '1'
          );
        } finally {
          view.unmount();
        }
      },
    })
  );
});
