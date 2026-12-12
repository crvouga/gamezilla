import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import type { AttemptLibrary } from './attempt-library';
import type { ContentAttempt } from './attempt-types';
import type { ContentLibrary } from './content-library';
import { decodePackDefinition } from './content-pack';

export type PackPuzzleProgress = {
  readonly puzzleId: string;
  readonly revisionId: string;
  readonly title: UserWritten<'puzzleTitle'>;
  readonly status: 'unplayed' | 'in-progress' | 'completed';
  readonly attemptId: string | null;
};

function newer(a: ContentAttempt, b: ContentAttempt): number {
  if (a.activity_order !== b.activity_order)
    return b.activity_order - a.activity_order;
  if (a.updated_at !== b.updated_at)
    return a.updated_at < b.updated_at ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

function isMoreRecent(
  candidate: ContentAttempt,
  current: ContentAttempt | undefined
): boolean {
  return current === undefined || newer(candidate, current) < 0;
}

function indexOrdinaryAttempts(
  attempts: readonly ContentAttempt[],
  packRevisionId: string
) {
  const latestBySource = new Map<string, ContentAttempt>();
  let active: ContentAttempt | undefined;
  for (const attempt of attempts) {
    if (attempt.mode !== 'ordinary') continue;
    if (isMoreRecent(attempt, latestBySource.get(attempt.source_id))) {
      latestBySource.set(attempt.source_id, attempt);
    }
    if (
      attempt.pack_revision_id === packRevisionId &&
      isMoreRecent(attempt, active)
    ) {
      active = attempt;
    }
  }
  return { latestBySource, active };
}

export function packProgress(args: {
  readonly content: ContentLibrary;
  readonly play: AttemptLibrary;
  readonly packRevisionId: string;
}) {
  const revisionsById = new Map(
    args.content.revisions.map((edition) => [edition.id, edition])
  );
  const pack = revisionsById.get(args.packRevisionId);
  const definition =
    pack?.kind === 'pack' ? decodePackDefinition(pack.definition) : null;
  if (definition === null) return null;
  const completed = new Set(
    args.play.completions.map((completion) => completion.puzzle_revision_id)
  );
  const { latestBySource, active } = indexOrdinaryAttempts(
    args.play.attempts,
    args.packRevisionId
  );
  const items: PackPuzzleProgress[] = definition.items.flatMap((item) => {
    const revision =
      item.revisionId === null ? undefined : revisionsById.get(item.revisionId);
    if (revision === undefined) return [];
    const attempt = latestBySource.get(revision.id);
    return [
      {
        puzzleId: item.puzzleId,
        revisionId: revision.id,
        title: revision.title,
        status: completed.has(revision.id)
          ? 'completed'
          : attempt === undefined
            ? 'unplayed'
            : 'in-progress',
        attemptId: attempt?.id ?? null,
      },
    ];
  });
  const next =
    (active === undefined || completed.has(active.source_id)
      ? undefined
      : items.find((item) => item.revisionId === active.source_id)) ??
    items.find((item) => item.status !== 'completed') ??
    null;
  const completedCount = items.filter(
    (item) => item.status === 'completed'
  ).length;
  return {
    items,
    completedCount,
    total: definition.items.length,
    complete:
      definition.items.length > 0 && completedCount === definition.items.length,
    next,
  };
}
