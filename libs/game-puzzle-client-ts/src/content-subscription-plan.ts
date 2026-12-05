import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import type { ContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { CONTENT_PAGE_SIZE } from '@libs/game-puzzle-shared-ts/content-query-scope';
import type { ContentSubject } from '@libs/puzzle-draft-client-ts/content-places';
import type { ContentPages } from '@libs/puzzle-draft-client-ts/use-content-pages';
import type { SyncEngineQuerySubscriptionSpec } from '@pkgs/sync-engine-client-ts/sync-engine-port';

type Plan = SyncEngineQuerySubscriptionSpec[];
type Selection = {
  gameId: string;
  subject: ContentSubject;
  content: ContentLibrary;
  play: AttemptLibrary;
  pages: ContentPages;
};
type Attempt = AttemptLibrary['attempts'][number];

function batches(name: string, ids: readonly string[], key = 'ids'): Plan {
  const sorted = [...new Set(ids)].sort();
  const pageCount = Math.ceil(sorted.length / CONTENT_PAGE_SIZE);
  const starts = Array.from(
    { length: pageCount },
    (_, page) => page * CONTENT_PAGE_SIZE
  );
  return starts.map((start) => ({
    name,
    params: { [key]: sorted.slice(start, start + CONTENT_PAGE_SIZE) },
  }));
}

function openedRootIds(view: ContentSubject, attempt: Attempt | undefined) {
  if (view.kind === 'edition')
    return [
      view.revisionId,
      ...(view.packRevisionId === null ? [] : [view.packRevisionId]),
    ];
  if (attempt === undefined) return [];
  return [
    ...(attempt.mode === 'ordinary' ? [attempt.source_id] : []),
    ...(attempt.pack_revision_id === null ? [] : [attempt.pack_revision_id]),
  ];
}

function platformPackIdsOf(
  content: ContentLibrary,
  withPlatformPacks: boolean
) {
  if (!withPlatformPacks) return [];
  return content.revisions
    .filter(
      (edition) => edition.kind === 'pack' && isBundledContent(edition.id)
    )
    .map((edition) => edition.id);
}

function definitionItems(selection: Selection, rootIds: readonly string[]) {
  const { content, subject: view } = selection;
  const document =
    view.kind === 'builder'
      ? content.documents.find((entry) => entry.id === view.documentId)
      : undefined;
  const draft = content.drafts.find(
    (entry) => entry.id === document?.working_draft_id
  );
  const definitions = content.revisions
    .filter(
      (edition) => rootIds.includes(edition.id) && edition.kind === 'pack'
    )
    .map((edition) => edition.definition);
  if (document?.kind === 'pack' && draft !== undefined)
    definitions.push(draft.definition);
  return definitions.flatMap(
    (definition) => decodePackDefinition(definition)?.items ?? []
  );
}

function selectedRoots(selection: Selection, withPlatformPacks: boolean) {
  const view = selection.subject;
  const attempt =
    view.kind === 'attempt'
      ? selection.play.attempts.find((entry) => entry.id === view.attemptId)
      : undefined;
  const rootIds = [
    ...new Set([
      ...openedRootIds(view, attempt),
      ...platformPackIdsOf(selection.content, withPlatformPacks),
    ]),
  ];
  return { attempt, rootIds, items: definitionItems(selection, rootIds) };
}

type Roots = ReturnType<typeof selectedRoots>;

function sharedRequests(selection: Selection): Plan {
  const { gameId, pages } = selection;
  return [
    { name: 'puzzleContentPlatformPacks', params: { gameId } },
    ...pages.published.cursors().map((cursor) => ({
      name: 'puzzleContentPublished',
      params: { gameId, ...cursor },
    })),
    ...pages.owned.afterIds().map((afterId) => ({
      name: 'puzzleContentOwned',
      params: { gameId, afterId },
    })),
    ...pages.attempts.cursors().map((cursor) => ({
      name: 'puzzleContentAttemptsOwned',
      params: { gameId, ...cursor },
    })),
  ];
}

function viewRequests(selection: Selection): Plan {
  const { gameId, subject: view, pages } = selection;
  switch (view.kind) {
    case 'library':
      return [];
    case 'builder':
      return [
        {
          name: 'puzzleContentOwned',
          params: { gameId, documentId: view.documentId },
        },
        ...pages.drafts.afterIds().map((afterId) => ({
          name: 'puzzleContentDraftCopies',
          params: { documentId: view.documentId, afterId },
        })),
      ];
    case 'attempt':
      return [
        {
          name: 'puzzleContentAttemptsOwned',
          params: { gameId, attemptId: view.attemptId },
        },
        ...pages.positions.afterIds().map((afterId) => ({
          name: 'puzzleContentPositionsOwned',
          params: { attemptId: view.attemptId, afterId },
        })),
      ];
    case 'edition':
      return [
        {
          name: 'puzzleContentAttemptsOwned',
          params: { gameId, sourceId: view.revisionId },
        },
      ];
  }
}

function rootBatchRequests(roots: Roots): Plan {
  const editionIds = [
    ...roots.rootIds,
    ...roots.items.flatMap((item) =>
      item.revisionId === null ? [] : [item.revisionId]
    ),
  ];
  const unresolvedPuzzleIds = roots.items
    .filter((item) => item.revisionId === null)
    .map((item) => item.puzzleId);
  return [
    ...batches('puzzleContentEditions', editionIds),
    ...batches('puzzleContentDocumentsById', unresolvedPuzzleIds),
    ...batches('puzzleContentCompletionsOwned', editionIds, 'revisionIds'),
  ];
}

function packRequests(selection: Selection, rootIds: readonly string[]): Plan {
  const { gameId, content } = selection;
  const packIds = rootIds.filter((id) =>
    content.revisions.some((entry) => entry.id === id && entry.kind === 'pack')
  );
  return packIds.flatMap((revisionId) => [
    { name: 'puzzleContentPackItems', params: { revisionId } },
    {
      name: 'puzzleContentAttemptsOwned',
      params: { gameId, packRevisionId: revisionId, unfinishedOnly: true },
    },
  ]);
}

function planFor(selection: Selection, withPlatformPacks: boolean): Plan {
  const roots = selectedRoots(selection, withPlatformPacks);
  return [
    ...sharedRequests(selection),
    ...viewRequests(selection),
    ...rootBatchRequests(roots),
    ...packRequests(selection, roots.rootIds),
  ];
}

export function contentSubscriptionPlan(selection: Selection): Plan {
  return planFor(selection, false);
}

export function contentPreloadPlan(selection: Selection): Plan {
  const needed = new Set(
    contentSubscriptionPlan(selection).map((request) => JSON.stringify(request))
  );
  return planFor(selection, true).filter(
    (request) => !needed.has(JSON.stringify(request))
  );
}
