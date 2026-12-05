import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import type { ContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import {
  byNewestPublication,
  CONTENT_PAGE_SIZE,
  PUBLISHED_PAGE_START,
  type PublishedPageCursor,
} from '@libs/game-puzzle-shared-ts/content-query-scope';
import type { ContentDocument } from '@libs/game-puzzle-shared-ts/content-types';
import { type Accessor, createMemo, createSignal } from 'solid-js';
import type { ContentSubject } from './content-places';

export type ContentIdPage = {
  readonly afterIds: Accessor<readonly string[]>;
  readonly limit: Accessor<number>;
  readonly hasMore: Accessor<boolean>;
  readonly more: () => void;
};
export const byContentId = (a: { id: string }, b: { id: string }): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function createIdPage(
  rows: Accessor<readonly { id: string }[]>,
  key?: Accessor<string>
): ContentIdPage {
  const [afterIds, setAfterIds] = createSignal((): readonly string[] => {
    key?.();
    return [''];
  });
  const limit = createMemo(() => afterIds().length * CONTENT_PAGE_SIZE);
  const ordered = createMemo(() => rows().toSorted(byContentId));
  const hasMore = () => ordered().length >= limit();
  const more = (): void => {
    const last = ordered()[limit() - 1];
    if (hasMore() && last !== undefined)
      setAfterIds((prior) =>
        prior.includes(last.id) ? prior : [...prior, last.id]
      );
  };
  return { afterIds, limit, hasMore, more };
}

export type PublishedPage = {
  readonly cursors: Accessor<readonly PublishedPageCursor[]>;
  readonly documents: Accessor<readonly ContentDocument[]>;
  readonly hasMore: Accessor<boolean>;
  readonly more: () => void;
};

export function createPublishedPage(
  rows: Accessor<readonly ContentDocument[]>
): PublishedPage {
  const [cursors, setCursors] = createSignal<readonly PublishedPageCursor[]>([
    PUBLISHED_PAGE_START,
  ]);
  const limit = createMemo(() => cursors().length * CONTENT_PAGE_SIZE);
  const ordered = createMemo(() =>
    rows()
      .filter(
        (doc) => doc.published_revision_id !== null && !isBundledContent(doc.id)
      )
      .toSorted(byNewestPublication)
  );
  const documents = createMemo(() => ordered().slice(0, limit()));
  const edge = () => documents()[limit() - 1];
  const hasMore = () => edge()?.published_at != null;
  const more = (): void => {
    const last = edge();
    if (last?.published_at == null) return;
    const next = { beforeAt: last.published_at, beforeId: last.id };
    setCursors((prior) =>
      prior.some((cursor) => cursor.beforeId === last.id)
        ? prior
        : [...prior, next]
    );
  };
  return { cursors, documents, hasMore, more };
}

type AttemptCursor = {
  readonly beforeOrder: number;
  readonly beforeAt: string;
  readonly beforeId: string;
};

function createAttemptPage(play: Accessor<AttemptLibrary>) {
  const [cursors, setCursors] = createSignal<readonly AttemptCursor[]>([
    {
      beforeOrder: Number.MAX_SAFE_INTEGER,
      beforeAt: '9999-12-31T23:59:59.999Z',
      beforeId: '',
    },
  ]);
  const limit = () => cursors().length * CONTENT_PAGE_SIZE;
  const more = (): void => {
    const last = play().attempts[limit() - 1];
    if (last === undefined) return;
    const next: AttemptCursor = {
      beforeOrder: last.activity_order,
      beforeAt: last.updated_at,
      beforeId: last.id,
    };
    setCursors((prior) =>
      prior.some((cursor) => cursor.beforeId === last.id)
        ? prior
        : [...prior, next]
    );
  };
  return {
    cursors,
    limit,
    hasMore: () => play().attempts.length >= limit(),
    more,
  };
}

function createSubjectPages(
  content: Accessor<ContentLibrary>,
  play: Accessor<AttemptLibrary>,
  subject: Accessor<ContentSubject>
) {
  const draftDocument = () => {
    const current = subject();
    return current.kind === 'builder' ? current.documentId : '';
  };
  const positionAttempt = () => {
    const current = subject();
    return current.kind === 'attempt' ? current.attemptId : '';
  };
  return {
    drafts: createIdPage(
      () =>
        content().drafts.filter(
          (draft) => draft.document_id === draftDocument()
        ),
      draftDocument
    ),
    positions: createIdPage(
      () =>
        play().positions.filter(
          (position) => position.attempt_id === positionAttempt()
        ),
      positionAttempt
    ),
  };
}

export function useContentPages(
  content: Accessor<ContentLibrary>,
  play: Accessor<AttemptLibrary>,
  subject: Accessor<ContentSubject>
) {
  const myId = useMyId();
  const published = createPublishedPage(() => content().documents);
  const owned = createIdPage(() =>
    content().documents.filter((doc) => doc.owner_id === myId())
  );
  const { drafts, positions } = createSubjectPages(content, play, subject);
  const attempts = createAttemptPage(play);
  return {
    published,
    owned,
    drafts,
    positions,
    attempts: {
      cursors: attempts.cursors,
      limit: attempts.limit,
      hasMore: attempts.hasMore,
      more: attempts.more,
    },
  };
}
export type ContentPages = ReturnType<typeof useContentPages>;
