import {
  chooseAttemptOpening,
  readAttemptLibrary,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import { readContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { startAttemptFor } from './attempt-actions';
import { contentClient } from './content-actions';
import type { ContentHarness } from './content-system';
import { exampleContentCatalog } from './example-app';

export async function startPuzzleAgainFor(
  s: ContentHarness,
  clientId: string,
  title: string
): Promise<void> {
  const db = contentClient(s, clientId).db;
  const content = await readContentLibrary(db);
  const play = await readAttemptLibrary(db);
  const revision = content.revisions.find(
    (edition) =>
      edition.kind === 'puzzle' && storedText(edition.title) === title
  );
  const game =
    revision === undefined
      ? undefined
      : exampleContentCatalog.byId(revision.game_id);
  if (revision === undefined || game === undefined)
    throw new Error('Choose an available puzzle');
  const opening = chooseAttemptOpening({
    content,
    play,
    game,
    revisionId: revision.id,
    packRevisionId: null,
  });
  if (opening.kind === 'start') {
    const earlier = s.playSelections.get(clientId);
    await startAttemptFor(s, clientId, { title, revisionId: revision.id });
    if (earlier !== undefined) s.earlierPlay.set(clientId, earlier);
    return;
  }
  const attempt = play.attempts.find((entry) => entry.id === opening.attemptId);
  if (attempt !== undefined)
    s.playSelections.set(clientId, {
      attemptId: attempt.id,
      positionId: attempt.current_position_id,
    });
}

export const startPuzzleAgain = defineAction({
  name: 'startPuzzleAgain',
  act: startPuzzleAgainFor,
});

export const ATTEMPT_REOPEN_ACTIONS = [startPuzzleAgain] as const;
