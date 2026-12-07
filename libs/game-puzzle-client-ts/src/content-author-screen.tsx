import type {
  ContentBody,
  ContentDocument,
  ContentDraft,
} from '@libs/game-puzzle-shared-ts/content-types';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { PuzzleBuilder } from '@libs/puzzle-builder-client-ts/puzzle-builder';
import { contentPlaceOf } from '@libs/puzzle-draft-client-ts/content-places';
import {
  useContentGame,
  useContentPlace,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { PackBuilder } from '@libs/puzzle-pack-builder-client-ts/pack-builder';
import {
  ContentAuthorScreenView,
  type ContentAuthorScreenViewProps,
} from '@libs/puzzle-workspace-client-ts/content-author-screen-view';
import { dynamic, type JSX } from '@solidjs/web';
import { type Accessor, createMemo, Show } from 'solid-js';

const builders = { puzzle: PuzzleBuilder, pack: PackBuilder };

const NO_BODY: ContentBody = {
  title: '',
  description: '',
  difficulty: '',
  definition: '',
};
const NO_SAVE = { saving: false, dirty: false, error: null } as const;

function AuthorUnavailable(props: {
  documentId: string;
  status: ContentAuthorScreenViewProps['status'];
  denial: ContentAuthorScreenViewProps['denial'];
  kind: ContentAuthorScreenViewProps['kind'];
  onReturnToLibrary: () => void;
}): JSX.Element {
  const game = useContentGame();
  const nav = useContentPlace();
  return (
    <ContentAuthorScreenView
      status={props.status}
      denial={props.denial}
      documentId={props.documentId}
      kind={props.kind}
      body={NO_BODY}
      save={NO_SAVE}
      conflicted={false}
      metadataDisabled
      disabled
      place={contentPlaceOf('builder', nav.place())}
      onOpen={nav.open}
      standing={{ kind: 'validate', invalid: false }}
      onChangeBody={() => undefined}
      onSaveAgain={() => undefined}
      onReturnToLibrary={props.onReturnToLibrary}
      onLeave={game.back}
    />
  );
}

function useAuthorDenial(
  data: ReturnType<typeof useContentLibraryState>,
  document: Accessor<ContentDocument | undefined>
) {
  const decision = useDecision(PERMISSION.puzzlesEditContent, () => ({
    puzzleOwnerId: document()?.owner_id ?? '',
  }));
  return useDeniedView({
    get decision() {
      return data.isLoading() || document() === undefined ? null : decision();
    },
  });
}

function authorStatus(
  data: ReturnType<typeof useContentLibraryState>,
  document: ContentDocument | undefined,
  initial: ContentDraft | null
): ContentAuthorScreenViewProps['status'] {
  if (data.isLoading()) return 'loading';
  if (document === undefined) return data.isFetching() ? 'loading' : 'gone';
  if (initial !== null) return 'ready';
  return data.isFetching() ? 'loading' : 'missing';
}

/** `ContentAuthorScreenView` wired to the library, permissions and saves. */
export function ContentAuthorScreen(props: {
  documentId: string;
}): JSX.Element {
  const game = useContentGame();
  const data = useContentLibraryState();
  const document = createMemo(() =>
    data
      .content()
      .documents.find(
        (entry) => entry.id === props.documentId && entry.deleted_at === null
      )
  );
  const initial = createMemo<ContentDraft | null>(
    (first) =>
      first ??
      data
        .content()
        .drafts.find((entry) => entry.id === document()?.working_draft_id) ??
      null
  );
  const denial = useAuthorDenial(data, document);
  const status = () => authorStatus(data, document(), initial());
  const workspaceInput = createMemo(() => {
    const doc = document();
    const first = initial();
    if (status() !== 'ready' || denial() !== undefined) return null;
    return doc === undefined || first === null
      ? null
      : { document: doc, initial: first };
  });
  const Builder = dynamic(() => builders[document()?.kind ?? 'puzzle']);
  const onReturnToLibrary = (): void => game.open({ kind: 'library' });
  return (
    <Show
      when={workspaceInput()}
      fallback={
        <AuthorUnavailable
          documentId={props.documentId}
          status={status()}
          denial={denial()}
          kind={document()?.kind ?? 'puzzle'}
          onReturnToLibrary={onReturnToLibrary}
        />
      }
    >
      {(input) => (
        <Builder
          document={input().document}
          initial={input().initial}
          onReturnToLibrary={onReturnToLibrary}
        />
      )}
    </Show>
  );
}
