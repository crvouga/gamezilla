import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import {
  type ContentLibrary,
  discoverContent,
  workingContentDraft,
} from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import type {
  ContentKind,
  ContentRevision,
} from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import {
  type ContentText,
  useContentText,
} from '@libs/moderation-client-ts/use-content-text';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { contentPlaceOf } from '@libs/puzzle-draft-client-ts/content-places';
import {
  useContentGame,
  useContentPlace,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import {
  byContentId,
  type ContentPages,
} from '@libs/puzzle-draft-client-ts/use-content-pages';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { dynamic, type JSX } from '@solidjs/web';
import { type Accessor, createMemo } from 'solid-js';
import { shippedPacks } from './content-packs';
import {
  type ContentLibraryAttempt,
  type ContentLibraryDraft,
  PuzzlePacksHomeScreenView,
} from './puzzle-packs-home-screen-view';
import { useContentCreate } from './use-content-create';
import { useContentPlay } from './use-content-play';

function previewOf(
  content: ContentLibrary,
  kind: ContentKind,
  definition: string
): string | undefined {
  if (kind === 'puzzle') return definition || undefined;
  const items = decodePackDefinition(definition)?.items ?? [];
  for (const item of items) {
    const revision = content.revisions.find(
      (entry) => entry.id === item.revisionId
    );
    if (revision !== undefined) return revision.definition || undefined;
    const draft = workingContentDraft(content, item.puzzleId);
    if (draft !== null) return draft.definition || undefined;
  }
  return undefined;
}

function progressOf(
  content: ContentLibrary,
  play: AttemptLibrary,
  edition: Pick<ContentRevision, 'id' | 'kind'>
) {
  if (edition.kind !== 'pack') return undefined;
  const progress = packProgress({ content, play, packRevisionId: edition.id });
  return progress === null
    ? undefined
    : { completed: progress.completedCount, total: progress.total };
}

function withPreview(
  content: ContentLibrary,
  play: AttemptLibrary,
  edition: ContentRevision,
  text: ContentText
) {
  return {
    ...edition,
    title: text.title(edition),
    description: text.description(edition),
    preview: previewOf(content, edition.kind, edition.definition),
    progress: progressOf(content, play, edition),
  };
}

function packOf(
  args: {
    readonly content: ContentLibrary;
    readonly play: AttemptLibrary;
    readonly text: ContentText;
  },
  packRevisionId: string | null
) {
  const { content, play } = args;
  const pack =
    packRevisionId === null
      ? undefined
      : content.revisions.find((entry) => entry.id === packRevisionId);
  const progress =
    pack === undefined ? undefined : progressOf(content, play, pack);
  return pack === undefined || progress === undefined
    ? undefined
    : { title: args.text.title(pack), ...progress };
}

function savedAttempts(args: {
  content: ContentLibrary;
  play: AttemptLibrary;
  limit: number;
  mode: 'ordinary' | 'playtest';
  text: ContentText;
}): readonly ContentLibraryAttempt[] {
  return args.play.attempts
    .slice(0, args.limit)
    .filter((attempt) => attempt.mode === args.mode)
    .map((attempt) => {
      const source =
        args.mode === 'ordinary'
          ? args.content.revisions.find(
              (entry) => entry.id === attempt.source_id
            )
          : args.content.drafts.find((entry) => entry.id === attempt.source_id);
      return {
        id: attempt.id,
        title: args.text.title(source),
        preview: source?.definition,
        difficulty: source?.difficulty,
        pack: packOf(args, attempt.pack_revision_id),
        completed:
          args.mode === 'ordinary' &&
          args.play.completions.some(
            (entry) => entry.puzzle_revision_id === attempt.source_id
          ),
      };
    });
}

function ownedDrafts(
  content: ContentLibrary,
  ownerId: string,
  limit: number,
  text: ContentText
): readonly ContentLibraryDraft[] {
  return content.documents
    .filter((doc) => doc.owner_id === ownerId)
    .toSorted(byContentId)
    .slice(0, limit)
    .filter((doc) => doc.deleted_at === null)
    .map((doc) => {
      const draft = workingContentDraft(content, doc.id);
      return {
        id: doc.id,
        kind: doc.kind,
        title: text.title(draft ?? undefined),
        status: doc.status,
        preview: previewOf(content, doc.kind, draft?.definition ?? ''),
      };
    });
}

function publishedEditions(
  content: ContentLibrary,
  play: AttemptLibrary,
  page: {
    readonly gameId: string;
    readonly documents: ContentLibrary['documents'];
    readonly text: ContentText;
  }
) {
  const documents = page.documents;
  const editions = discoverContent({ ...content, documents }, page.gameId);
  const rank = new Map(
    documents.map((doc, index) => [doc.published_revision_id, index])
  );
  return editions
    .toSorted((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
    .map((edition) => withPreview(content, play, edition, page.text));
}

function useLibraryDenials() {
  const decision = useDecision(PERMISSION.puzzlesReadOwnContent);
  const personalDenial = useDeniedView({
    get decision() {
      return decision();
    },
  });
  const mayCreate = useDecision(PERMISSION.puzzlesCreateContent);
  const createDenial = useDeniedView({
    get decision() {
      return mayCreate();
    },
  });
  return { personalDenial, createDenial };
}

type LibraryListSource = Pick<
  ReturnType<typeof useContentLibraryState>,
  'content' | 'play'
> & {
  readonly pages: {
    readonly published: Pick<ContentPages['published'], 'documents'>;
    readonly owned: Pick<ContentPages['owned'], 'limit'>;
    readonly attempts: Pick<ContentPages['attempts'], 'limit'>;
  };
};

export function useLibraryLists(
  data: LibraryListSource,
  input: {
    readonly gameId: string;
    readonly myId: Accessor<string>;
    readonly text: ContentText;
  }
) {
  const { gameId, myId, text } = input;
  const attemptList = (mode: 'ordinary' | 'playtest') => {
    const list = createMemo(() =>
      savedAttempts({
        content: data.content(),
        play: data.play(),
        limit: data.pages.attempts.limit(),
        mode,
        text,
      })
    );
    return list;
  };
  const bundled = createMemo(() =>
    shippedPacks(data.content(), gameId).map((pack) =>
      withPreview(data.content(), data.play(), pack, text)
    )
  );
  const drafts = createMemo(() =>
    ownedDrafts(data.content(), myId(), data.pages.owned.limit(), text)
  );
  const published = createMemo(() =>
    publishedEditions(data.content(), data.play(), {
      gameId,
      documents: data.pages.published.documents(),
      text,
    })
  );
  const attempts = attemptList('ordinary');
  const playtests = attemptList('playtest');
  return { bundled, drafts, attempts, playtests, published };
}

export function ContentLibraryScreen(): JSX.Element {
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const myId = useMyId();
  const { personalDenial, createDenial } = useLibraryDenials();
  const creation = useContentCreate();
  const pages = data.pages;
  const lists = useLibraryLists(data, {
    gameId: game.id,
    myId,
    text: useContentText(),
  });
  const preview = game.client.Preview;
  const Preview = dynamic(() => preview);
  const openEdition = (revisionId: string): void =>
    game.open({ kind: 'edition', revisionId, packRevisionId: null });
  const player = useContentPlay();
  return (
    <PuzzlePacksHomeScreenView
      gameId={game.id}
      status={data.isLoading() ? 'loading' : 'ready'}
      place={contentPlaceOf(game.section, nav.place())}
      onOpen={nav.open}
      title={game.title}
      create={creation.state()}
      createDenial={createDenial()}
      canCreatePuzzle={game.client.authoring !== undefined}
      onCreate={creation.create}
      bundledPacks={lists.bundled()}
      personalDenial={personalDenial()}
      drafts={lists.drafts()}
      attempts={lists.attempts()}
      playtests={lists.playtests()}
      published={lists.published()}
      syncing={data.isFetching()}
      more={{
        owned: pages.owned.hasMore(),
        attempts: pages.attempts.hasMore(),
        published: pages.published.hasMore(),
      }}
      renderPreview={
        preview === undefined
          ? undefined
          : (definition) => <Preview definition={definition} />
      }
      onOpenEdition={openEdition}
      onPlay={(revisionId) => player.play(revisionId, null)}
      starting={player.starting() ?? undefined}
      playFailure={player.failure()?.message}
      onRetryPlay={player.retry}
      onOpenDraft={(documentId) => game.open({ kind: 'builder', documentId })}
      onOpenAttempt={(attemptId) => game.open({ kind: 'attempt', attemptId })}
      onMoreOwned={pages.owned.more}
      onMoreAttempts={pages.attempts.more}
      onMorePublished={pages.published.more}
    />
  );
}
