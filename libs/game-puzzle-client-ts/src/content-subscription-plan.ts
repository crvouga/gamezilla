import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import type { ContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { CONTENT_PAGE_SIZE } from '@libs/game-puzzle-shared-ts/content-query-scope';
import type { SyncEngineQuerySubscriptionSpec } from '@pkgs/sync-engine-client-ts/subscribe-queries-types';
import type { ContentSubject } from './content-places';
import type { ContentPages } from './use-content-pages';

type Plan = SyncEngineQuerySubscriptionSpec[];
type Selection = {
  gameId: string;
  subject: ContentSubject;
  content: ContentLibrary;
  play: AttemptLibrary;
  pages: ContentPages;
};

function batches(name: string, ids: readonly string[], key = 'ids'): Plan {
  const sorted = [...new Set(ids)].sort();
  const requests: Plan = [];
  for (let start = 0; start < sorted.length; start += CONTENT_PAGE_SIZE)
    requests.push({
      name,
      params: { [key]: sorted.slice(start, start + CONTENT_PAGE_SIZE) },
    });
  return requests;
}

function selectedRoots(selection: Selection, withPlatformPacks: boolean) {
  const view = selection.subject;
  const attempt =
    view.kind === 'attempt'
      ? selection.play.attempts.find((entry) => entry.id === view.attemptId)
      : undefined;
  const platformPackIds = withPlatformPacks
    ? selection.content.revisions
        .filter(
          (edition) => edition.kind === 'pack' && isBundledContent(edition.id)
        )
        .map((edition) => edition.id)
    : [];
  const openedIds =
    view.kind === 'edition'
      ? [
          view.revisionId,
          ...(view.packRevisionId === null ? [] : [view.packRevisionId]),
        ]
      : attempt === undefined
        ? []
        : [
            ...(attempt.mode === 'ordinary' ? [attempt.source_id] : []),
            ...(attempt.pack_revision_id === null
              ? []
              : [attempt.pack_revision_id]),
          ];
  const rootIds = [...new Set([...openedIds, ...platformPackIds])];
  const document =
    view.kind === 'builder'
      ? selection.content.documents.find(
          (entry) => entry.id === view.documentId
        )
      : undefined;
  const draft = selection.content.drafts.find(
    (entry) => entry.id === document?.working_draft_id
  );
  const definitions = selection.content.revisions
    .filter(
      (edition) => rootIds.includes(edition.id) && edition.kind === 'pack'
    )
    .map((edition) => edition.definition);
  if (document?.kind === 'pack' && draft !== undefined)
    definitions.push(draft.definition);
  const items = definitions.flatMap(
    (definition) => decodePackDefinition(definition)?.items ?? []
  );
  return { attempt, rootIds, items };
}

function planFor(selection: Selection, withPlatformPacks: boolean): Plan {
  const { gameId, subject: view, pages } = selection;
  const roots = selectedRoots(selection, withPlatformPacks);
  const requests: Plan = [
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
  if (view.kind === 'builder')
    requests.push(
      {
        name: 'puzzleContentOwned',
        params: { gameId, documentId: view.documentId },
      },
      ...pages.drafts.afterIds().map((afterId) => ({
        name: 'puzzleContentDraftCopies',
        params: { documentId: view.documentId, afterId },
      }))
    );
  if (view.kind === 'attempt')
    requests.push(
      {
        name: 'puzzleContentAttemptsOwned',
        params: { gameId, attemptId: view.attemptId },
      },
      ...pages.positions.afterIds().map((afterId) => ({
        name: 'puzzleContentPositionsOwned',
        params: { attemptId: view.attemptId, afterId },
      }))
    );
  if (view.kind === 'edition')
    requests.push({
      name: 'puzzleContentAttemptsOwned',
      params: { gameId, sourceId: view.revisionId },
    });
  const editionIds = [
    ...roots.rootIds,
    ...roots.items.flatMap((item) =>
      item.revisionId === null ? [] : [item.revisionId]
    ),
  ];
  const packIds = roots.rootIds.filter((id) =>
    selection.content.revisions.some(
      (entry) => entry.id === id && entry.kind === 'pack'
    )
  );
  requests.push(
    ...batches('puzzleContentEditions', editionIds),
    ...batches(
      'puzzleContentDocumentsById',
      roots.items
        .filter((item) => item.revisionId === null)
        .map((item) => item.puzzleId)
    ),
    ...batches('puzzleContentCompletionsOwned', editionIds, 'revisionIds')
  );
  for (const revisionId of packIds)
    requests.push(
      { name: 'puzzleContentPackItems', params: { revisionId } },
      {
        name: 'puzzleContentAttemptsOwned',
        params: { gameId, packRevisionId: revisionId, unfinishedOnly: true },
      }
    );
  return requests;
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
