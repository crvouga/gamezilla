import type { ContentProof } from '@libs/game-puzzle-shared-ts/content-proof';
import type { ContentDocument } from '@libs/game-puzzle-shared-ts/content-types';
import { withdrawPuzzleContentMutation } from '@libs/game-puzzle-shared-ts/withdraw-content-mutation';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { type Accessor, createMemo } from 'solid-js';
import { contentBuilderStanding } from './content-builder-standing';
import { useContentPublicationStatus } from './content-publication-status';
import { useContentPublication } from './use-content-publication';
import { useContentPublicationCopyState } from './use-content-publication-copy-state';

function useWithdraw(documentId: () => string): () => Promise<void> {
  const { t } = useLingui();
  const mutations = useMutationClient();
  return async () => {
    const result = await mutations.mutate(withdrawPuzzleContentMutation, {
      documentId: documentId(),
    });
    if (!result.ok)
      throw new Error(
        result.failures[0]?.message ??
          t`The publication could not be withdrawn. Try again.`
      );
  };
}

export function useContentAuthorPublication(
  document: Accessor<ContentDocument>,
  writer: ReturnType<typeof useContentDraftSave>,
  checks: {
    playable?: () => boolean;
    proof?: () => ContentProof | null;
    waiting?: () => readonly { id: string; title: string }[];
  }
) {
  const game = useContentGame();
  const source = {
    get document() {
      return document();
    },
    writer,
  };
  const tools = useContentPublication(source, checks.proof ?? (() => null));
  const copyState = useContentPublicationCopyState(source);
  const status = useContentPublicationStatus(() => document().id);
  const withdraw = useWithdraw(() => document().id);
  const playable = checks.playable ?? (() => true);
  const waitingOn = () => checks.waiting?.().map((item) => item.title) ?? [];
  const standing = createMemo(() =>
    contentBuilderStanding({
      kind: document().kind,
      validation: tools.draft()?.validation_status ?? null,
      proven: tools.proven(),
      waitingOn: waitingOn(),
      copyState: copyState(),
      playable: playable(),
    })
  );
  return {
    tools,
    copyState,
    status,
    withdraw,
    playable,
    standing,
    waitingOn,
    openWaiting: (): void => {
      const documentId = checks.waiting?.()[0]?.id;
      if (documentId !== undefined) game.open({ kind: 'builder', documentId });
    },
    viewPublication: (): void => {
      const revisionId = document().published_revision_id;
      if (revisionId !== null)
        game.open({ kind: 'edition', revisionId, packRevisionId: null });
    },
  };
}

export type ContentAuthorPublication = ReturnType<
  typeof useContentAuthorPublication
>;
