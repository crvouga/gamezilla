import { startPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/start-attempt-mutation';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createSignal } from 'solid-js';
import { useContentGame } from './content-game-context';
import { useContentLibraryState } from './content-library-context';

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

function savedAttempt(
  data: ReturnType<typeof useContentLibraryState>,
  revisionId: string,
  packRevisionId: string | null
): string | undefined {
  const attempts = data
    .play()
    .attempts.filter(
      (attempt) =>
        attempt.mode === 'ordinary' &&
        attempt.source_id === revisionId &&
        attempt.deleted_at === null
    );
  return (
    attempts.find((attempt) => attempt.pack_revision_id === packRevisionId) ??
    attempts[0]
  )?.id;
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
  const start = async (
    revisionId: string,
    packRevisionId: string | null
  ): Promise<void> => {
    const attemptId = createId();
    setStarting(revisionId);
    setFailure(null);
    try {
      const result = await mutations.mutate(
        startPuzzleAttemptMutation(game.catalog),
        { revisionId, packRevisionId, attemptId, positionId: createId() }
      );
      if (result.ok) {
        game.open({ kind: 'attempt', attemptId });
        return;
      }
      setFailure({
        revisionId,
        packRevisionId,
        message:
          result.failures[0]?.message ??
          t`The attempt could not be saved. Try starting again.`,
      });
    } catch (error) {
      setFailure({
        revisionId,
        packRevisionId,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setStarting(null);
    }
  };
  const play = (revisionId: string, packRevisionId: string | null): void => {
    if (starting() !== null || !decision().allowed) return;
    const saved = savedAttempt(data, revisionId, packRevisionId);
    if (saved !== undefined) {
      game.open({ kind: 'attempt', attemptId: saved });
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
