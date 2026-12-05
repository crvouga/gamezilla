import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type { PuzzlePlayContext } from '@libs/puzzle-draft-client-ts/puzzle-content-client';

export function puzzlePlayContext(
  attempt: Pick<ContentAttempt, 'mode' | 'pack_revision_id'>
): PuzzlePlayContext {
  if (attempt.mode === 'playtest')
    return { kind: 'playtest', shellOffersWayOn: true };
  if (attempt.pack_revision_id !== null)
    return { kind: 'pack', shellOffersWayOn: true };
  return { kind: 'single', shellOffersWayOn: false };
}
