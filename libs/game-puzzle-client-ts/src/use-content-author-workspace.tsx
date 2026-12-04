import type {
  ContentDocument,
  ContentDraft,
} from '@libs/game-puzzle-shared-ts/content-types';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import { useContentLibraryState } from './content-library-context';
import { useContentAuthorPublication } from './use-content-author-publication';
import { useContentCopyChoice } from './use-content-copy-choice';
import { useContentDraftSave } from './use-content-draft-save';
import { useContentPackEdit } from './use-content-pack-edit';
import { useDraftEditHistory } from './use-draft-edit-history';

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

export function useContentAuthorWorkspace(
  document: Accessor<ContentDocument>,
  initial: Accessor<ContentDraft>
) {
  const data = useContentLibraryState();
  const history = useDraftEditHistory(() => document().id);
  const writer = useContentDraftSave(initial, history.record);
  const { adopting, setAdopting } = useAdoption(data, writer);
  const packTools = useContentPackEdit({
    get documentId() {
      return document().id;
    },
    writer,
    onSaved: (id) => {
      history.record(writer.draftId(), id);
      setAdopting(id);
    },
  });
  const chooseCopy = (draft: ContentDraft): void => {
    history.record(writer.draftId(), draft.id);
    writer.adopt(draft);
  };
  const copyChoice = useContentCopyChoice({
    get document() {
      return document();
    },
    onChoose: chooseCopy,
  });
  const publication = useContentAuthorPublication(document, writer);
  const [playtestId, setPlaytestId] = createSignal<string | null>(null);
  const [removing, setRemoving] = createSignal<string | null>(null);
  const [withdrawing, setWithdrawing] = createSignal(false);
  const packPending = () =>
    packTools.change.loading() || packTools.create.feedback() === 'loading';
  const disabled = () =>
    writer.saving() || adopting() !== null || packPending();
  const conflicted = () =>
    !writer.saving() && document().working_draft_id !== writer.draftId();
  return {
    writer,
    history,
    copyChoice,
    publication,
    playtestId,
    setPlaytestId,
    removing,
    setRemoving,
    withdrawing,
    setWithdrawing,
    adopting,
    packTools,
    packPending,
    disabled,
    conflicted,
  };
}

export type ContentAuthorWorkspace = ReturnType<
  typeof useContentAuthorWorkspace
>;
