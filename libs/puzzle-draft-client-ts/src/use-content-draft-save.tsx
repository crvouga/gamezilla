import {
  type ContentBody,
  type ContentDraft,
  contentBody,
} from '@libs/game-puzzle-shared-ts/content-types';
import { savePuzzleContentDraftMutation } from '@libs/game-puzzle-shared-ts/save-content-draft-mutation';
import { boundedAttemptsAsync } from '@pkgs/async-root-shared-ts/bounded-iteration';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createSignal, onCleanup, untrack } from 'solid-js';

type KeptDraft = {
  body: ContentBody;
  draftId: string;
  dirty: boolean;
};

function createKeptDraft(seed: ContentDraft) {
  const kept: KeptDraft = {
    body: contentBody(seed),
    draftId: seed.id,
    dirty: false,
  };
  const [body, setBody] = createSignal<ContentBody>(kept.body);
  const [draftId, setDraftId] = createSignal(kept.draftId);
  const [dirty, setDirty] = createSignal(kept.dirty);
  const keep = (next: Partial<KeptDraft>): void => {
    Object.assign(kept, next);
    setBody(kept.body);
    setDraftId(kept.draftId);
    setDirty(kept.dirty);
  };
  return { body, draftId, dirty, kept, keep };
}

const MAX_SAVES_PER_DRAIN = 10_000;

type DraftDrainPorts = {
  readonly kept: KeptDraft;
  readonly keep: (next: Partial<KeptDraft>) => void;
  readonly documentId: string;
  readonly mutations: ReturnType<typeof useMutationClient>;
  readonly createId: ReturnType<typeof useCreateId>;
  readonly onSaved: (from: string, to: string) => void;
  readonly setSaving: (value: boolean) => void;
  readonly setError: (value: string | null) => void;
  readonly unsavedMessage: () => string;
};

function createDraftDrain(ports: DraftDrainPorts) {
  const { kept, keep, mutations } = ports;
  let active: Promise<void> | null = null;
  let abandoned = false;
  let disposed = false;
  const hasPending = (): boolean => kept.dirty && !abandoned && !disposed;
  const saveOnce = async (): Promise<boolean> => {
    if (!hasPending()) return true;
    const value = kept.body;
    const parentId = kept.draftId;
    const nextId = ports.createId();
    const result = await mutations.mutate(savePuzzleContentDraftMutation, {
      documentId: ports.documentId,
      parentId,
      draftId: nextId,
      body: value,
    });
    if (!result.ok)
      throw new Error(result.failures[0]?.message ?? ports.unsavedMessage());
    ports.onSaved(parentId, nextId);
    keep({ draftId: nextId, dirty: kept.body !== value });
    return false;
  };
  const drain = async (): Promise<void> => {
    ports.setSaving(true);
    ports.setError(null);
    try {
      await boundedAttemptsAsync(MAX_SAVES_PER_DRAIN, async () =>
        (await saveOnce()) ? true : undefined
      );
    } catch (failure) {
      ports.setError(
        failure instanceof Error ? failure.message : ports.unsavedMessage()
      );
    } finally {
      ports.setSaving(false);
      active = null;
    }
  };
  const save = (): Promise<void> => {
    if (!kept.dirty) return active ?? Promise.resolve();
    active ??= drain();
    return active;
  };
  return {
    save,
    resume: (): void => {
      abandoned = false;
    },
    abandon: (): void => {
      abandoned = true;
    },
    dispose: (): void => {
      disposed = true;
    },
  };
}

export function useContentDraftSave(
  initial: () => ContentDraft,
  onSaved: (from: string, to: string) => void
) {
  const { t } = useLingui();
  const mutations = useMutationClient();
  const createId = useCreateId();
  const seed = untrack(initial);
  const { body, draftId, dirty, kept, keep } = createKeptDraft(seed);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const drain = createDraftDrain({
    kept,
    keep,
    documentId: seed.document_id,
    mutations,
    createId,
    onSaved,
    setSaving,
    setError,
    unsavedMessage: () => t`The draft could not be saved. Try saving again.`,
  });
  const change = (next: ContentBody): void => {
    if (JSON.stringify(next) === JSON.stringify(kept.body)) return;
    keep({ body: next, dirty: true });
    drain.resume();
    void drain.save();
  };
  const adopt = (draft: ContentDraft): void => {
    keep({ body: contentBody(draft), draftId: draft.id, dirty: false });
    setError(null);
  };
  usePendingOperation(
    () => dirty() || saving(),
    () => drain.abandon()
  );
  onCleanup(() => drain.dispose());
  return {
    body,
    draftId,
    saving,
    dirty,
    error,
    change,
    save: drain.save,
    adopt,
  };
}
