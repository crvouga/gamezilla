import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { type AttemptLibrary, projectAttemptPosition } from './attempt-library';
import type { ContentAttempt } from './attempt-types';
import type { ContentLibrary } from './content-library';

export type AttemptOpening =
  | { readonly kind: 'resume'; readonly attemptId: string }
  | { readonly kind: 'start' };

function newestFirst(a: ContentAttempt, b: ContentAttempt): number {
  if (a.activity_order !== b.activity_order)
    return b.activity_order - a.activity_order;
  if (a.updated_at !== b.updated_at)
    return a.updated_at < b.updated_at ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

function latestAttempt(
  play: AttemptLibrary,
  revisionId: string,
  packRevisionId: string | null
): ContentAttempt | undefined {
  const attempts = play.attempts
    .filter(
      (attempt) =>
        attempt.mode === 'ordinary' &&
        attempt.source_id === revisionId &&
        attempt.deleted_at === null
    )
    .toSorted(newestFirst);
  return (
    attempts.find((attempt) => attempt.pack_revision_id === packRevisionId) ??
    attempts[0]
  );
}

function attemptSolved(
  args: {
    readonly content: ContentLibrary;
    readonly play: AttemptLibrary;
    readonly game: PuzzleContent;
  },
  attempt: ContentAttempt
): boolean {
  const edition = args.content.revisions.find(
    (entry) => entry.id === attempt.source_id
  );
  const position = args.play.positions.find(
    (entry) => entry.id === attempt.current_position_id
  );
  if (edition === undefined || position === undefined) return false;
  return (
    projectAttemptPosition({
      position,
      definition: edition.definition,
      game: args.game,
    })?.complete ?? false
  );
}

/**
 * Starting a puzzle again resumes its unfinished attempt; a puzzle whose
 * latest attempt is solved begins a fresh one instead of opening solved.
 */
export function chooseAttemptOpening(args: {
  readonly content: ContentLibrary;
  readonly play: AttemptLibrary;
  readonly game: PuzzleContent;
  readonly revisionId: string;
  readonly packRevisionId: string | null;
}): AttemptOpening {
  const latest = latestAttempt(args.play, args.revisionId, args.packRevisionId);
  if (latest === undefined || attemptSolved(args, latest))
    return { kind: 'start' };
  return { kind: 'resume', attemptId: latest.id };
}
