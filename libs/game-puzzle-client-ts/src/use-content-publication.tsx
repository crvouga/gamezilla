import {
  type ContentLibrary,
  workingContentDraft,
} from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { contentDraftProof } from '@libs/game-puzzle-shared-ts/content-proof';
import type { ContentDocument } from '@libs/game-puzzle-shared-ts/content-types';
import { publishPuzzleContentMutation } from '@libs/game-puzzle-shared-ts/publish-content-mutation';
import { validatePuzzleContentDraftMutation } from '@libs/game-puzzle-shared-ts/validate-content-mutation';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { type ContentGame, useContentGame } from './content-game-context';
import { useContentLibraryState } from './content-library-context';
import type { useContentDraftSave } from './use-content-draft-save';

export type ContentPublicationProps = {
  document: ContentDocument;
  writer: ReturnType<typeof useContentDraftSave>;
};

type PublicationPorts = {
  readonly props: ContentPublicationProps;
  readonly game: ContentGame;
  readonly data: ReturnType<typeof useContentLibraryState>;
  readonly mutations: ReturnType<typeof useMutationClient>;
  readonly keepChanges: () => string;
  readonly notChecked: () => string;
};

function currentProofOf(ports: PublicationPorts) {
  const { props, game, data } = ports;
  const draft = () =>
    data.content().drafts.find((entry) => entry.id === props.writer.draftId());
  return contentDraftProof({
    content: data.content(),
    play: data.play(),
    game: game.content,
    draft: {
      document_id: props.document.id,
      definition: props.writer.body().definition,
      validation_solution:
        draft()?.definition === props.writer.body().definition
          ? (draft()?.validation_solution ?? null)
          : null,
    },
  });
}

async function runPublication(
  ports: PublicationPorts,
  publish: boolean
): Promise<void> {
  const { props, game, mutations } = ports;
  await props.writer.save();
  if (props.writer.dirty()) throw new Error(ports.keepChanges());
  const proof = currentProofOf(ports);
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

function waitingDrafts(
  document: ContentDocument,
  definition: string,
  library: ContentLibrary,
  untitled: string
): readonly { id: string; title: string }[] {
  if (document.kind !== 'pack') return [];
  const pack = decodePackDefinition(definition);
  return (pack?.items ?? []).flatMap((item) => {
    const doc = library.documents.find(
      (entry) => entry.id === item.puzzleId && entry.deleted_at === null
    );
    if (doc === undefined || doc.status === 'published') return [];
    const title = workingContentDraft(library, doc.id)?.title.trim() ?? '';
    return [{ id: doc.id, title: title === '' ? untitled : title }];
  });
}

export function useContentPublication(props: ContentPublicationProps) {
  const { t } = useLingui();
  const game = useContentGame();
  const data = useContentLibraryState();
  const mutations = useMutationClient();
  const ports: PublicationPorts = {
    props,
    game,
    data,
    mutations,
    keepChanges: () =>
      t`Keep the current changes before publishing. Try saving again.`,
    notChecked: () => t`The draft could not be checked. Try again.`,
  };
  const draft = () =>
    data.content().drafts.find((entry) => entry.id === props.writer.draftId());
  const waiting = () =>
    waitingDrafts(
      props.document,
      props.writer.body().definition,
      data.content(),
      t`Untitled draft`
    );
  const waitingOn = (): readonly string[] =>
    waiting().map((puzzle) => puzzle.title);
  return {
    draft,
    validate: () => runPublication(ports, false),
    publish: () => runPublication(ports, true),
    proven: () => currentProofOf(ports) !== null,
    waitingOn,
    firstWaiting: (): string | undefined => waiting()[0]?.id,
  };
}
