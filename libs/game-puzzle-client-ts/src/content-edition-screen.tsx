import type { ContentRevision } from '@libs/game-puzzle-shared-ts/content-types';
import {
  type ContentText,
  useContentText,
} from '@libs/moderation-client-ts/use-content-text';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { ContentPreview } from '@libs/puzzle-draft-client-ts/content-preview';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { contentEditionAvailable } from './content-availability';
import { ContentEditionScreenView } from './content-edition-screen-view';
import { ContentPackOverview } from './content-pack-overview';
import { ContentStartAttempt } from './content-start-attempt';

function EditionBody(props: {
  revisionId: string;
  isPack: boolean;
  definition: string;
}): JSX.Element {
  return (
    <Show
      when={props.isPack}
      fallback={<ContentPreview definition={props.definition} />}
    >
      <ContentPackOverview revisionId={props.revisionId} />
    </Show>
  );
}

function editionOf(current: ContentRevision | undefined, text: ContentText) {
  return current === undefined
    ? null
    : {
        id: current.id,
        documentId: current.document_id,
        kind: current.kind,
        title: text.title(current),
        difficulty: current.difficulty,
        description: text.description(current),
      };
}

/** `ContentEditionScreenView` wired to the library and permissions. */
export function ContentEditionScreen(props: {
  revisionId: string;
  packRevisionId: string | null;
}): JSX.Element {
  const game = useContentGame();
  const data = useContentLibraryState();
  const revision = createMemo(() =>
    data.content().revisions.find((entry) => entry.id === props.revisionId)
  );
  const document = createMemo(() =>
    data
      .content()
      .documents.find((entry) => entry.id === revision()?.document_id)
  );
  const available = () =>
    contentEditionAvailable(
      data.content(),
      props.revisionId,
      props.packRevisionId
    );
  const edit = useDecision(PERMISSION.puzzlesEditContent, () => ({
    puzzleOwnerId: document()?.owner_id ?? '',
  }));
  const play = useDecision(PERMISSION.puzzlesPlay);
  const playDenial = useDeniedView({
    get decision() {
      return play();
    },
  });
  const text = useContentText();
  const edition = createMemo(() => editionOf(revision(), text));
  return (
    <ContentEditionScreenView
      edition={edition()}
      available={available()}
      canEdit={edit().allowed}
      playDenial={playDenial()}
      startAttempt={
        <ContentStartAttempt
          revisionId={props.revisionId}
          packRevisionId={props.packRevisionId}
          disabled={!available()}
        />
      }
      body={
        <EditionBody
          revisionId={props.revisionId}
          isPack={revision()?.kind === 'pack'}
          definition={revision()?.definition ?? ''}
        />
      }
      onEditWorkingDraft={() => {
        const documentId = revision()?.document_id;
        if (documentId !== undefined)
          game.open({ kind: 'builder', documentId });
      }}
      onReturnToLibrary={() => game.open({ kind: 'library' })}
    />
  );
}
