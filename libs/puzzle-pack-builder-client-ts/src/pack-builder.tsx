import {
  type ContentLibrary,
  workingContentDraft,
} from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import {
  type ContentText,
  useContentText,
} from '@libs/moderation-client-ts/use-content-text';
import { contentPlaceOf } from '@libs/puzzle-draft-client-ts/content-places';
import { useContentPlace } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import {
  type BuilderInput,
  useContentAuthorWorkspace,
} from '@libs/puzzle-draft-client-ts/use-content-author-workspace';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import { useContentAuthorPublication } from '@libs/puzzle-publication-client-ts/author-publication';
import { BuilderWorkspace } from '@libs/puzzle-workspace-client-ts/builder-workspace';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createEffect, createMemo, createSignal, untrack } from 'solid-js';
import { ContentPackEditor } from './content-pack-editor';
import { ContentPackRemoval } from './content-pack-items';
import { ContentPackPreview } from './content-pack-preview';
import { useContentPackEdit } from './use-content-pack-edit';

function useAdoption(
  data: ReturnType<typeof useContentLibraryState>,
  writer: ReturnType<typeof useContentDraftSave>
) {
  const [adopting, setAdopting] = createSignal<string | null>(null);
  createEffect(
    () => data.content().drafts.find((entry) => entry.id === adopting()),
    (draft) => {
      if (draft === undefined) return;
      untrack(() => writer.adopt(draft));
      setAdopting(null);
    }
  );
  return { adopting, setAdopting };
}

function waitingDrafts(
  definition: string,
  library: ContentLibrary,
  untitled: string,
  text: ContentText
): readonly { id: string; title: string }[] {
  const pack = decodePackDefinition(definition);
  return (pack?.items ?? []).flatMap((item) => {
    const doc = library.documents.find(
      (entry) => entry.id === item.puzzleId && entry.deleted_at === null
    );
    if (doc === undefined || doc.status === 'published') return [];
    const title = text
      .title(workingContentDraft(library, doc.id) ?? undefined)
      .trim();
    return [{ id: doc.id, title: title === '' ? untitled : title }];
  });
}

function PackPreview(props: { definition: string }) {
  const nav = useContentPlace();
  const selected = () => {
    const place = contentPlaceOf('builder', nav.place());
    return place.screen === 'preview' ? place.puzzleId : null;
  };
  const preview = (puzzleId: string | null) =>
    nav.open({ screen: 'preview', puzzleId });
  return (
    <ContentPackPreview
      definition={props.definition}
      puzzleId={selected()}
      onSelect={preview}
      onBack={() => preview(null)}
    />
  );
}

export function PackBuilder(props: BuilderInput) {
  const { t } = useLingui();
  const workspace = useContentAuthorWorkspace(
    () => props.document,
    () => props.initial
  );
  const { writer, history } = workspace;
  const data = useContentLibraryState();
  const text = useContentText();
  const { adopting, setAdopting } = useAdoption(data, writer);
  const tools = useContentPackEdit({
    get documentId() {
      return props.document.id;
    },
    writer,
    onSaved: (id) => {
      history.record(writer.draftId(), id);
      setAdopting(id);
    },
  });
  const [removing, setRemoving] = createSignal<string | null>(null);
  const locked = () =>
    adopting() !== null ||
    tools.change.loading() ||
    tools.create.phase() === 'loading';
  const definition = () => writer.body().definition;
  const waiting = createMemo(() =>
    waitingDrafts(definition(), data.content(), t`Untitled draft`, text)
  );
  const publication = useContentAuthorPublication(
    () => props.document,
    writer,
    { waiting }
  );
  return (
    <BuilderWorkspace
      {...props}
      workspace={workspace}
      publication={publication}
      editingLocked={locked()}
      stage={
        <ContentPackEditor
          writer={writer}
          disabled={writer.saving() || locked() || workspace.conflicted()}
          tools={tools}
          onRemove={setRemoving}
        />
      }
      preview={<PackPreview definition={definition()} />}
      confirms={
        <ContentPackRemoval
          puzzleId={removing()}
          tools={tools}
          onClose={() => setRemoving(null)}
        />
      }
    />
  );
}
