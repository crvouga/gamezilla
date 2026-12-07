import { contentPlaceOf } from '@libs/puzzle-draft-client-ts/content-places';
import {
  useContentGame,
  useContentPlace,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import type {
  BuilderInput,
  ContentAuthorWorkspace,
} from '@libs/puzzle-draft-client-ts/use-content-author-workspace';
import type { ContentAuthorPublication } from '@libs/puzzle-publication-client-ts/author-publication';
import { ContentPublicationControls } from '@libs/puzzle-publication-client-ts/content-publication-controls';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';
import { ContentAuthorConfirms } from './content-author-confirms';
import { ContentAuthorCopiesList } from './content-author-copies-list';
import { ContentAuthorScreenView } from './content-author-screen-view';
import { ContentDraftHistory } from './content-draft-history';

type WorkspaceProps = BuilderInput & {
  workspace: ContentAuthorWorkspace;
  publication: ContentAuthorPublication;
  editingLocked?: boolean;
  previewable?: boolean;
  stage: JSX.Element;
  preview: JSX.Element;
  playtest?: (next: Accessor<boolean>) => JSX.Element;
  confirms?: JSX.Element;
};

function workspaceSlots(props: WorkspaceProps, disabled: Accessor<boolean>) {
  const { workspace, publication } = props;
  const { writer } = workspace;
  const nav = useContentPlace();
  return {
    get history() {
      return (
        <ContentDraftHistory
          writer={writer}
          history={workspace.history}
          disabled={disabled() || workspace.conflicted() || writer.dirty()}
        />
      );
    },
    get publication() {
      return (
        <ContentPublicationControls
          document={props.document}
          publication={publication}
          disabled={disabled() || workspace.conflicted()}
          before={props.playtest}
          onWithdraw={() => workspace.setWithdrawing(true)}
          onFix={(screen) => nav.open({ screen })}
        />
      );
    },
    get keptCopies() {
      return (
        <ContentAuthorCopiesList
          document={props.document}
          currentId={writer.draftId()}
          disabled={disabled() || writer.dirty()}
          onSelect={workspace.copyChoice.select}
        />
      );
    },
    get confirms() {
      return (
        <>
          <ContentAuthorConfirms
            workspace={workspace}
            publication={publication}
            disabled={disabled()}
          />
          {props.confirms}
        </>
      );
    },
  };
}

export function BuilderWorkspace(props: WorkspaceProps): JSX.Element {
  const { workspace, publication } = props;
  const { writer } = workspace;
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const disabled = () => writer.saving() || props.editingLocked === true;
  const slots = workspaceSlots(props, disabled);
  return (
    <ContentAuthorScreenView
      status="ready"
      documentId={props.document.id}
      draftId={writer.draftId()}
      kind={props.document.kind}
      body={writer.body()}
      save={{
        saving: writer.saving(),
        dirty: writer.dirty(),
        error: writer.error(),
      }}
      conflicted={workspace.conflicted() && !props.editingLocked}
      metadataDisabled={props.editingLocked === true}
      disabled={disabled()}
      place={contentPlaceOf('builder', nav.place())}
      onOpen={nav.open}
      standing={publication.standing()}
      playable={publication.playable()}
      previewable={props.previewable}
      copies={
        data
          .content()
          .drafts.filter((draft) => draft.document_id === props.document.id)
          .length
      }
      stage={props.stage}
      preview={props.preview}
      {...slots}
      refusal={publication.status.refusal()}
      refused={publication.status.refused()}
      onChangeBody={writer.change}
      onSaveAgain={() => void writer.save()}
      onOpenWaiting={publication.openWaiting}
      onViewPublication={publication.viewPublication}
      onReturnToLibrary={props.onReturnToLibrary}
      onLeave={game.back}
    />
  );
}
