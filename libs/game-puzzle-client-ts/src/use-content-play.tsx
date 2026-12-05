import { chooseAttemptOpening } from '@libs/game-puzzle-shared-ts/attempt-library';
import { startPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/start-attempt-mutation';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createSignal } from 'solid-js';

export type ContentPlayFailure = {
  readonly revisionId: string;
  readonly packRevisionId: string | null;
  readonly message: string;
};

export type ContentPlay = {
  readonly play: (revisionId: string, packRevisionId: string | null) => void;
  readonly starting: Accessor<string | null>;
  readonly failure: Accessor<ContentPlayFailure | null>;
  readonly retry: () => void;
  readonly allowed: Accessor<boolean>;
};

type StartPorts = {
  readonly game: ReturnType<typeof useContentGame>;
  readonly mutations: ReturnType<typeof useMutationClient>;
  readonly createId: ReturnType<typeof useCreateId>;
  readonly unsaved: () => string;
  readonly setStarting: (revisionId: string | null) => void;
  readonly setFailure: (failure: ContentPlayFailure | null) => void;
};

async function startAttempt(
  ports: StartPorts,
  revisionId: string,
  packRevisionId: string | null
): Promise<void> {
  const attemptId = ports.createId();
  ports.setStarting(revisionId);
  ports.setFailure(null);
  try {
    const result = await ports.mutations.mutate(
      startPuzzleAttemptMutation(ports.game.catalog),
      { revisionId, packRevisionId, attemptId, positionId: ports.createId() }
    );
    if (result.ok) {
      ports.game.open({ kind: 'attempt', attemptId });
      return;
    }
    ports.setFailure({
      revisionId,
      packRevisionId,
      message: result.failures[0]?.message ?? ports.unsaved(),
    });
  } catch (error) {
    ports.setFailure({
      revisionId,
      packRevisionId,
      message: error instanceof Error ? error.message : String(error),
    });
  } finally {
    ports.setStarting(null);
  }
}

export function useContentPlay(): ContentPlay {
  const { t } = useLingui();
  const game = useContentGame();
  const data = useContentLibraryState();
  const mutations = useMutationClient();
  const createId = useCreateId();
  const decision = useDecision(PERMISSION.puzzlesPlay);
  const [starting, setStarting] = createSignal<string | null>(null);
  const [failure, setFailure] = createSignal<ContentPlayFailure | null>(null);
  const start = (revisionId: string, packRevisionId: string | null) =>
    startAttempt(
      {
        game,
        mutations,
        createId,
        unsaved: () => t`The attempt could not be saved. Try starting again.`,
        setStarting,
        setFailure,
      },
      revisionId,
      packRevisionId
    );
  const play = (revisionId: string, packRevisionId: string | null): void => {
    if (starting() !== null || !decision().allowed) return;
    const opening = chooseAttemptOpening({
      content: data.content(),
      play: data.play(),
      game: game.content,
      revisionId,
      packRevisionId,
    });
    if (opening.kind === 'resume') {
      game.open({ kind: 'attempt', attemptId: opening.attemptId });
      return;
    }
    void start(revisionId, packRevisionId);
  };
  return {
    play,
    starting,
    failure,
    retry: () => {
      const failed = failure();
      if (failed !== null) play(failed.revisionId, failed.packRevisionId);
    },
    allowed: () => decision().allowed,
  };
}
