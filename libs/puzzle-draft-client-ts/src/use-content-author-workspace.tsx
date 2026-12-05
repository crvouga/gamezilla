import type {
  ContentDocument,
  ContentDraft,
} from '@libs/game-puzzle-shared-ts/content-types';
import { type Accessor, createSignal } from 'solid-js';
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
  return {
    writer,
    history,
    copyChoice,
    withdrawing,
    setWithdrawing,
    conflicted: () =>
      !writer.saving() && document().working_draft_id !== writer.draftId(),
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
