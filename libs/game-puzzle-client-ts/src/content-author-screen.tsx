import type { ContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import type {
  ContentBody,
  ContentDocument,
  ContentDraft,
} from '@libs/game-puzzle-shared-ts/content-types';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { ContentAuthorConfirms } from './content-author-confirms';
import { ContentAuthorCopiesList } from './content-author-copies-list';
import {
  ContentAuthorScreenView,
  type ContentAuthorScreenViewProps,
  type ContentAuthorStatus,
} from './content-author-screen-view';
import { ContentAuthorStage } from './content-author-stage';
import { ContentDraftHistory } from './content-draft-history';
import { contentDraftPreviewable } from './content-draft-playable';
import { ContentDraftPlaytest } from './content-draft-playtest';
import { useContentGame, useContentPlace } from './content-game-context';
import { useContentLibraryState } from './content-library-context';
import { ContentPackEditor } from './content-pack-editor';
import { ContentPackPreview } from './content-pack-preview';
import { type ContentBuilderPlace, contentPlaceOf } from './content-places';
import { ContentPreview } from './content-preview';
import { ContentPublicationControls } from './content-publication-controls';
import {
  type ContentAuthorWorkspace,
  useContentAuthorWorkspace,
} from './use-content-author-workspace';
import { useDeniedView } from './use-denied-view';

const NO_BODY: ContentBody = {
  title: '',
  description: '',
  difficulty: '',
  definition: '',
};
const NO_SAVE = { saving: false, dirty: false, error: null } as const;

function AuthorStage(props: {
  document: ContentDocument;
  workspace: ContentAuthorWorkspace;
}): JSX.Element {
  const nav = useContentPlace();
  return (
    <Show
      when={props.document.kind === 'pack'}
      fallback={
        <ContentAuthorStage
          writer={props.workspace.writer}
          disabled={props.workspace.adopting() !== null}
          onChooseCopy={() => nav.open({ screen: 'copies' })}
        />
      }
    >
      <ContentPackEditor
        writer={props.workspace.writer}
        disabled={props.workspace.disabled()}
        tools={props.workspace.packTools}
        onRemove={props.workspace.setRemoving}
      />
    </Show>
  );
}

function AuthorPreview(props: {
  document: ContentDocument;
  workspace: ContentAuthorWorkspace;
  place: ContentBuilderPlace;
  onOpen: (place: ContentBuilderPlace) => void;
}): JSX.Element {
  const definition = () => props.workspace.writer.body().definition;
  return (
    <Show
      when={props.document.kind === 'pack'}
      fallback={<ContentPreview definition={definition()} />}
    >
      <ContentPackPreview
        definition={definition()}
        puzzleId={
          props.place.screen === 'preview' ? props.place.puzzleId : null
        }
        onSelect={(puzzleId) => props.onOpen({ screen: 'preview', puzzleId })}
        onBack={() => props.onOpen({ screen: 'preview', puzzleId: null })}
      />
    </Show>
  );
}

function AuthorPublication(props: {
  document: ContentDocument;
  workspace: ContentAuthorWorkspace;
}): JSX.Element {
  const nav = useContentPlace();
  return (
    <ContentPublicationControls
      document={props.document}
      publication={props.workspace.publication}
      disabled={props.workspace.disabled() || props.workspace.conflicted()}
      onWithdraw={() => props.workspace.setWithdrawing(true)}
      onFix={(where) => nav.open({ screen: where })}
      before={(next) => (
        <Show when={props.document.kind === 'puzzle'}>
          <ContentDraftPlaytest
            documentId={props.document.id}
            writer={props.workspace.writer}
            next={next()}
            again={props.workspace.publication.tools.proven()}
            disabled={props.workspace.disabled()}
            attemptId={props.workspace.playtestId()}
            onStarted={props.workspace.setPlaytestId}
          />
        </Show>
      )}
    />
  );
}

function AuthorHistory(props: {
  workspace: ContentAuthorWorkspace;
}): JSX.Element {
  return (
    <ContentDraftHistory
      writer={props.workspace.writer}
      history={props.workspace.history}
      disabled={
        props.workspace.disabled() ||
        props.workspace.conflicted() ||
        props.workspace.writer.dirty()
      }
    />
  );
}

function draftSaveState(writer: ContentAuthorWorkspace['writer']) {
  return {
    saving: writer.saving(),
    dirty: writer.dirty(),
    error: writer.error(),
  };
}

function metadataLocked(workspace: ContentAuthorWorkspace): boolean {
  return workspace.adopting() !== null || workspace.packPending();
}

function copiesOf(content: ContentLibrary, documentId: string): number {
  return content.drafts.filter((draft) => draft.document_id === documentId)
    .length;
}

type AuthorSlots = Pick<
  ContentAuthorScreenViewProps,
  'history' | 'stage' | 'preview' | 'publication' | 'keptCopies' | 'confirms'
>;

function authorSlots(input: {
  document: () => ContentDocument;
  workspace: ContentAuthorWorkspace;
  place: () => ContentBuilderPlace;
  onOpen: (place: ContentBuilderPlace) => void;
}): AuthorSlots {
  const { workspace } = input;
  return {
    get history() {
      return <AuthorHistory workspace={workspace} />;
    },
    get stage() {
      return <AuthorStage document={input.document()} workspace={workspace} />;
    },
    get preview() {
      return (
        <AuthorPreview
          document={input.document()}
          workspace={workspace}
          place={input.place()}
          onOpen={input.onOpen}
        />
      );
    },
    get publication() {
      return (
        <AuthorPublication document={input.document()} workspace={workspace} />
      );
    },
    get keptCopies() {
      return (
        <ContentAuthorCopiesList
          document={input.document()}
          currentId={workspace.writer.draftId()}
          disabled={workspace.disabled() || workspace.writer.dirty()}
          onSelect={workspace.copyChoice.select}
        />
      );
    },
    get confirms() {
      return <ContentAuthorConfirms workspace={workspace} />;
    },
  };
}

function AuthorWorkspaceScreen(props: {
  document: ContentDocument;
  initial: ContentDraft;
  onReturnToLibrary: () => void;
}): JSX.Element {
  const workspace = useContentAuthorWorkspace(
    () => props.document,
    () => props.initial
  );
  const { writer } = workspace;
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const place = () => contentPlaceOf('builder', nav.place());
  const copies = () => copiesOf(data.content(), props.document.id);
  const slots = authorSlots({
    document: () => props.document,
    workspace,
    place,
    onOpen: nav.open,
  });
  return (
    <ContentAuthorScreenView
      status="ready"
      documentId={props.document.id}
      draftId={writer.draftId()}
      kind={props.document.kind}
      body={writer.body()}
      save={draftSaveState(writer)}
      conflicted={workspace.conflicted()}
      metadataDisabled={metadataLocked(workspace)}
      disabled={workspace.disabled()}
      place={place()}
      onOpen={nav.open}
      standing={workspace.publication.standing()}
      playable={workspace.publication.playable()}
      previewable={contentDraftPreviewable(
        game.client,
        props.document.kind,
        writer.body().definition
      )}
      puzzles={decodePackDefinition(writer.body().definition)?.items.length}
      copies={copies()}
      refusal={workspace.publication.status.refusal()}
      refused={workspace.publication.status.refused()}
      onChangeBody={writer.change}
      onSaveAgain={() => {
        void writer.save();
      }}
      onOpenWaiting={workspace.publication.openWaiting}
      onViewPublication={workspace.publication.viewPublication}
      onReturnToLibrary={props.onReturnToLibrary}
      onLeave={game.back}
      {...slots}
    />
  );
}

function AuthorFallback(props: {
  documentId: string;
  document: ContentDocument | undefined;
  status: ContentAuthorStatus;
  denial: DenialView | undefined;
  onReturnToLibrary: () => void;
}): JSX.Element {
  const game = useContentGame();
  const nav = useContentPlace();
  return (
    <ContentAuthorScreenView
      status={props.status}
      denial={props.denial}
      documentId={props.documentId}
      kind={props.document?.kind ?? 'puzzle'}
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

function useAuthorDocument(documentId: () => string) {
  const game = useContentGame();
  const data = useContentLibraryState();
  const document = createMemo(() =>
    data
      .content()
      .documents.find(
        (entry) => entry.id === documentId() && entry.deleted_at === null
      )
  );
  const draft = createMemo(() =>
    data
      .content()
      .drafts.find((entry) => entry.id === document()?.working_draft_id)
  );
  const initial = createMemo<ContentDraft | null>(
    (first) => first ?? draft() ?? null
  );
  const decision = useDecision(PERMISSION.puzzlesEditContent, () => ({
    puzzleOwnerId: document()?.owner_id ?? '',
  }));
  const denial = useDeniedView({
    get decision() {
      return data.isLoading() ? null : decision();
    },
  });
  const status = (): ContentAuthorStatus => {
    if (data.isLoading()) return 'loading';
    if (document() === undefined) return data.isFetching() ? 'loading' : 'gone';
    return initial() === null ? 'missing' : 'ready';
  };
  return { game, document, initial, denial, status };
}

/** `ContentAuthorScreenView` wired to the library, permissions and saves. */
export function ContentAuthorScreen(props: {
  documentId: string;
}): JSX.Element {
  const { game, document, initial, denial, status } = useAuthorDocument(
    () => props.documentId
  );
  const workspaceInput = createMemo(() => {
    const doc = document();
    const first = initial();
    if (status() !== 'ready' || denial() !== undefined) return null;
    return doc === undefined || first === null
      ? null
      : { document: doc, initial: first };
  });
  const onReturnToLibrary = (): void => game.open({ kind: 'library' });
  return (
    <Show
      when={workspaceInput()}
      fallback={
        <AuthorFallback
          documentId={props.documentId}
          document={document()}
          status={status()}
          denial={denial()}
          onReturnToLibrary={onReturnToLibrary}
        />
      }
    >
      {(input) => (
        <AuthorWorkspaceScreen
          document={input().document}
          initial={input().initial}
          onReturnToLibrary={onReturnToLibrary}
        />
      )}
    </Show>
  );
}
