import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import type { ContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { CONTENT_PAGE_SIZE } from '@libs/game-puzzle-shared-ts/content-query-scope';
import type { PackDefinition } from '@libs/game-puzzle-shared-ts/content-types';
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

function selectedRootIds(selection: Selection): string[] {
  const view = selection.subject;
  const attempt =
    view.kind === 'attempt'
      ? selection.play.attempts.find((entry) => entry.id === view.attemptId)
      : undefined;
  return openedRootIds(view, attempt);
}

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

function rootBatchRequests(
  rootIds: readonly string[],
  items: PackDefinition['items'],
  hydrated = false
): Plan {
  const editionIds = [
    ...rootIds,
    ...items.flatMap((item) =>
      item.revisionId === null ? [] : [item.revisionId]
    ),
  ];
  const unresolvedPuzzleIds = items
    .filter((item) => item.revisionId === null)
    .map((item) => item.puzzleId);
  return [
    ...(hydrated
      ? []
      : [
          ...batches('puzzleContentEditions', editionIds),
          ...batches('puzzleContentDocumentsById', unresolvedPuzzleIds),
        ]),
    ...batches('puzzleContentCompletionsOwned', editionIds, 'revisionIds'),
  ];
}

function packRequests(
  gameId: string,
  revisionId: string,
  hydrated = false
): Plan {
  return [
    ...(hydrated
      ? []
      : [{ name: 'puzzleContentPackItems', params: { revisionId } }]),
    {
      name: 'puzzleContentAttemptsOwned',
      params: { gameId, packRevisionId: revisionId, unfinishedOnly: true },
    },
  ];
}

export function contentSubscriptionPlan(selection: Selection): Plan {
  const rootIds = selectedRootIds(selection);
  const packIds = rootIds.filter((id) =>
    selection.content.revisions.some(
      (entry) => entry.id === id && entry.kind === 'pack'
    )
  );
  return [
    ...sharedRequests(selection),
    ...viewRequests(selection),
    ...rootBatchRequests(rootIds, definitionItems(selection, rootIds)),
    ...packIds.flatMap((id) => packRequests(selection.gameId, id)),
  ];
}

export function contentPreloadPlan(selection: Selection): Plan {
  const { content, gameId } = selection;
  const loaded = new Set(content.revisions.map((edition) => edition.id));
  return content.revisions
    .filter(
      (edition) => edition.kind === 'pack' && isBundledContent(edition.id)
    )
    .flatMap((pack) => {
      const items = decodePackDefinition(pack.definition)?.items ?? [];
      const hydrated =
        items.length > 0 &&
        items.every(
          (item) => item.revisionId !== null && loaded.has(item.revisionId)
        );
      return [
        ...rootBatchRequests([pack.id], items, hydrated),
        ...packRequests(gameId, pack.id, hydrated),
      ];
    });
}
