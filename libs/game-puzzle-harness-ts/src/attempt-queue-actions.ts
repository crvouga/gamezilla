import {
  attemptContinuations,
  readAttemptLibrary,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { fireEvent } from '@solidjs/testing-library';
import { selectedPlay } from './attempt-actions';
import { contentClient } from './content-actions';
import { openContentPlace, openLibraryEntry } from './content-screen-places';
import { contentWait, waitForContent } from './content-sync';
import type { ContentHarness } from './content-system';
import { mountContentExample } from './mount-content-example';

/** Two moves in one event, before the first is saved: both are kept, in order. */
export const playTwoMovesAtOnce = defineAction({
  name: 'playTwoMovesAtOnce',
  act: async (s: ContentHarness, clientId: string) => {
    const selection = selectedPlay(s, clientId);
    const client = contentClient(s, clientId);
    const view = await mountContentExample(s, clientId);
    try {
      const wait = contentWait(s);
      await openLibraryEntry(
        wait,
        view,
        `content-attempt-${selection.attemptId}`
      );
      await waitForContent(s, () =>
        Promise.resolve(view.queryByTestId('counting-step-one') !== null)
      );
      const step = view.getByTestId<HTMLButtonElement>('counting-step-one');
      fireEvent.click(step);
      s.notices.set('second-move-playable', String(!step.disabled));
      fireEvent.click(step);
      await openContentPlace(wait, view, 'progress');
      await waitForContent(s, () =>
        Promise.resolve(view.queryByText('Completion saved') !== null)
      );
      const library = await readAttemptLibrary(client.db);
      s.notices.set(
        'moves-saved-in-order',
        String(attemptContinuations(library, selection.attemptId).length === 1)
      );
    } finally {
      view.unmount();
    }
  },
});
