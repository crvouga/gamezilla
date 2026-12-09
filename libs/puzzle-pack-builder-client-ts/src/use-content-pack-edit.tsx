import { createPuzzleFromPackMutation } from '@libs/game-puzzle-shared-ts/create-pack-puzzle-mutation';
import { editPuzzlePackMutation } from '@libs/game-puzzle-shared-ts/edit-pack-mutation';
import type { PackEdit } from '@libs/game-puzzle-shared-ts/pack-edit';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import { createAsync } from '@pkgs/async-root-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import {
  type MutationButtonLabels,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createSignal } from 'solid-js';

function useCreateLabels(): MutationButtonLabels {
  const { t } = useLingui();
  return {
    get idle() {
      return t`Create puzzle in this pack`;
    },
    get loading() {
      return t`Creating…`;
    },
    get error() {
      return t`Couldn't create the puzzle`;
    },
  };
}

type PackEditProps = {
  documentId: string;
  writer: ReturnType<typeof useContentDraftSave>;
  onSaved: (id: string) => void;
};

function usePackChange(props: PackEditProps) {
  const { t } = useLingui();
  const mutations = useMutationClient();
  const createId = useCreateId();
  return createAsync({
    operation: async (_context, edit: PackEdit) => {
      await props.writer.save();
      if (props.writer.dirty())
        throw new Error(t`Save the current changes before changing the pack.`);
      const draftId = createId();
      const result = await mutations.mutate(editPuzzlePackMutation, {
        documentId: props.documentId,
        parentId: props.writer.draftId(),
        draftId,
        edit,
      });
      if (!result.ok)
        throw new Error(
          result.failures[0]?.message ??
            t`The pack change was not saved. Try again.`
        );
      props.onSaved(draftId);
    },
  });
}

function usePackCreate(props: PackEditProps, setCreated: (id: string) => void) {
  const { t } = useLingui();
  const game = useContentGame();
  const mutations = useMutationClient();
  const createId = useCreateId();
  return useMutationButton({
    operation: async () => {
      await props.writer.save();
      const definition = game.client.authoring?.initialDefinition();
      if (props.writer.dirty() || definition === undefined)
        throw new Error(
          t`Save the pack and choose a game with a puzzle editor.`
        );
      const puzzleId = createId();
      const packDraftId = createId();
      const result = await mutations.mutate(
        createPuzzleFromPackMutation(game.catalog),
        {
          packId: props.documentId,
          parentId: props.writer.draftId(),
          packDraftId,
          puzzleId,
          puzzleDraftId: createId(),
          body: {
            title: t`Untitled puzzle`,
            description: '',
            difficulty: '',
            definition,
          },
        }
      );
      if (!result.ok)
        throw new Error(
          result.failures[0]?.message ??
            t`The new puzzle could not be kept in this pack. Try again.`
        );
      props.onSaved(packDraftId);
      setCreated(puzzleId);
    },
    labels: useCreateLabels(),
  });
}

export function useContentPackEdit(props: PackEditProps) {
  const { t } = useLingui();
  const toast = useToast();
  const [created, setCreated] = createSignal<string | null>(null);
  const change = usePackChange(props);
  const run = (edit: PackEdit): Promise<void> => change.run(edit);
  const attempt = (edit: PackEdit, onFailure: () => void): void => {
    run(edit).catch(onFailure);
  };
  const failure = (retry?: () => void) => (): void => {
    toast.error(
      t`Couldn't change the pack`,
      retry === undefined ? undefined : { retry: { onClick: retry } }
    );
  };
  const execute = (edit: PackEdit): void =>
    attempt(
      edit,
      failure(() => attempt(edit, failure()))
    );
  const create = usePackCreate(props, setCreated);
  return { change, run, execute, create, created };
}
