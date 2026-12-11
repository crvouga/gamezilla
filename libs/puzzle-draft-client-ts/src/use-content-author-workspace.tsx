import type {
  ContentDocument,
  ContentDraft,
} from '@libs/game-puzzle-shared-ts/content-types';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import { useContentCopyChoice } from './use-content-copy-choice';
import { useContentDraftSave } from './use-content-draft-save';
import { useDraftEditHistory } from './use-draft-edit-history';

export function useContentAuthorWorkspace(
  document: Accessor<ContentDocument>,
  initial: Accessor<ContentDraft>
) {
  const history = useDraftEditHistory(() => document().id);
  const writer = useContentDraftSave(initial, history.record);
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
  const [withdrawing, setWithdrawing] = createSignal(false);
  const written = new Set<string>();
  createEffect(writer.draftId, (id) => {
    written.add(id);
  });
  return {
    writer,
    history,
    copyChoice,
    withdrawing,
    setWithdrawing,
    conflicted: () => {
      const working = document().working_draft_id;
      return (
        !writer.saving() &&
        working !== writer.draftId() &&
        (working === null || !written.has(working))
      );
    },
  };
}

export type ContentAuthorWorkspace = ReturnType<
  typeof useContentAuthorWorkspace
>;
export type BuilderInput = {
  document: ContentDocument;
  initial: ContentDraft;
  onReturnToLibrary: () => void;
};
