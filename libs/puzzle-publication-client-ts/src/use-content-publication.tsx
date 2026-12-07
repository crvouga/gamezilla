import type { ContentProof } from '@libs/game-puzzle-shared-ts/content-proof';
import type { ContentDocument } from '@libs/game-puzzle-shared-ts/content-types';
import { publishPuzzleContentMutation } from '@libs/game-puzzle-shared-ts/publish-content-mutation';
import { validatePuzzleContentDraftMutation } from '@libs/game-puzzle-shared-ts/validate-content-mutation';
import {
  type ContentGame,
  useContentGame,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';

export type ContentPublicationProps = {
  document: ContentDocument;
  writer: ReturnType<typeof useContentDraftSave>;
};

type PublicationPorts = {
  readonly props: ContentPublicationProps;
  readonly game: ContentGame;
  readonly proof: () => ContentProof | null;
  readonly mutations: ReturnType<typeof useMutationClient>;
  readonly keepChanges: () => string;
  readonly notChecked: () => string;
};

async function runPublication(
  ports: PublicationPorts,
  publish: boolean
): Promise<void> {
  const { props, game, mutations } = ports;
  await props.writer.save();
  if (props.writer.dirty()) throw new Error(ports.keepChanges());
  const proof = ports.proof();
  const args = {
    documentId: props.document.id,
    draftId: props.writer.draftId(),
    ...(proof?.kind === 'playtest'
      ? { playtestAttemptId: proof.attemptId }
      : {}),
  };
  const result = await mutations.mutate(
    publish
      ? publishPuzzleContentMutation(game.catalog)
      : validatePuzzleContentDraftMutation(game.catalog),
    args
  );
  if (!result.ok)
    throw new Error(result.failures[0]?.message ?? ports.notChecked());
}

export function useContentPublication(
  props: ContentPublicationProps,
  proof: () => ContentProof | null
) {
  const { t } = useLingui();
  const game = useContentGame();
  const data = useContentLibraryState();
  const mutations = useMutationClient();
  const ports: PublicationPorts = {
    props,
    game,
    proof,
    mutations,
    keepChanges: () =>
      t`Keep the current changes before publishing. Try saving again.`,
    notChecked: () => t`The draft could not be checked. Try again.`,
  };
  const draft = () =>
    data.content().drafts.find((entry) => entry.id === props.writer.draftId());
  return {
    draft,
    validate: () => runPublication(ports, false),
    publish: () => runPublication(ports, true),
    proven: () => ports.proof() !== null,
  };
}
