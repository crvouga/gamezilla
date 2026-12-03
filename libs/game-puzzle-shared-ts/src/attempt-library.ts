import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { currentAttemptState } from './attempt-history';
import {
  type AttemptHistory,
  type AttemptPosition,
  type ContentAttempt,
  type ContentCompletion,
  decodeAttemptHistory,
} from './attempt-types';
import type { ContentLibrary } from './content-library';

export type AttemptLibrary = {
  readonly attempts: readonly ContentAttempt[];
  readonly positions: readonly AttemptPosition[];
  readonly completions: readonly ContentCompletion[];
};

export async function readAttemptLibrary(
  db: MutationDb
): Promise<AttemptLibrary> {
  return {
    attempts: await db.query(
      sql<ContentAttempt>`SELECT * FROM puzzle_content_attempts WHERE deleted_at IS NULL`
    ),
    positions: await db.query(
      sql<AttemptPosition>`SELECT * FROM puzzle_content_positions WHERE deleted_at IS NULL`
    ),
    completions: await db.query(
      sql<ContentCompletion>`SELECT * FROM puzzle_content_completions WHERE deleted_at IS NULL`
    ),
  };
}

export function attemptContinuations(
  library: AttemptLibrary,
  attemptId: string
): readonly AttemptPosition[] {
  const positions = library.positions.filter(
    (position) => position.attempt_id === attemptId
  );
  const parents = new Set(positions.map((position) => position.parent_id));
  return positions.filter((position) => !parents.has(position.id));
}

export function projectAttemptPosition(args: {
  readonly position: AttemptPosition;
  readonly definition: string;
  readonly game: PuzzleContent;
}) {
  const history = decodeAttemptHistory(args.position.history);
  return history === null ? null : projectAttemptHistory({ ...args, history });
}

export function projectAttemptHistory(args: {
  readonly history: AttemptHistory;
  readonly definition: string;
  readonly game: PuzzleContent;
}) {
  const { history } = args;
  const state = currentAttemptState(history);
  const validation = args.game.rules.validateState(args.definition, state);
  if (!validation.valid) return null;
  return {
    state,
    complete: args.game.rules.complete(args.definition, state),
    canUndo: args.game.history === 'snapshots' && history.cursor > 0,
    canRedo:
      args.game.history === 'snapshots' &&
      history.cursor < history.entries.length - 1,
  };
}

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
