import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import { restartPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/restart-attempt-mutation';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { PlayIcon, RotateCcwIcon } from '@pkgs/ui-root-client-ts/icons';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, createSignal, Show } from 'solid-js';

type RestartRequest = {
  readonly earlierAttemptId: string;
  readonly attemptId: string;
  readonly positionId: string;
};

function useContentAttemptReplay(
  newRequest: () => RestartRequest,
  save: (args: RestartRequest) => Promise<void>,
  onFailure: (args: RestartRequest) => void
) {
  const game = useContentGame();
  const library = useContentLibraryState();
  const [replay, setReplay] = createSignal<RestartRequest | null>(null);
  const [replaySaved, setReplaySaved] = createSignal(false);
  const openableReplay = (): RestartRequest | null => {
    const args = replay();
    if (args === null || !replaySaved()) return null;
    const { attempts, positions } = library.play();
    return attempts.some((row) => row.id === args.attemptId) &&
      positions.some(
        (row) => row.id === args.positionId && row.attempt_id === args.attemptId
      )
      ? args
      : null;
  };
  createEffect(openableReplay, (args) => {
    if (args === null) return;
    setReplay(null);
    setReplaySaved(false);
    game.open({ kind: 'attempt', attemptId: args.attemptId });
  });
  return {
    replaying: () => replay() !== null,
    playAgain: async (): Promise<void> => {
      if (replay() !== null) return;
      const args = newRequest();
      setReplay(args);
      try {
        await save(args);
        setReplaySaved(true);
      } catch {
        setReplay(null);
        onFailure(args);
      }
    },
  };
}

export function useContentAttemptRestart(attempt: Accessor<ContentAttempt>) {
  const { t } = useLingui();
  const game = useContentGame();
  const mutations = useMutationClient();
  const createId = useCreateId();
  const [request, setRequest] = createSignal<RestartRequest | null>(null);
  const [created, setCreated] = createSignal<string | null>(null);
  const newRequest = (): RestartRequest => ({
    earlierAttemptId: attempt().id,
    attemptId: createId(),
    positionId: createId(),
  });
  const save = async (args: RestartRequest): Promise<void> => {
    const result = await mutations.mutate(
      restartPuzzleAttemptMutation(game.catalog),
      args
    );
    if (!result.ok)
      throw new Error(
        result.failures[0]?.message ??
          t`A new attempt could not be saved. Your earlier attempt is still here. Try again.`
      );
  };
  return {
    ask: (): void => {
      setRequest(newRequest());
    },
    asking: () => request() !== null,
    close: (): void => {
      setRequest(null);
    },
    restart: async (): Promise<void> => {
      const args = request();
      if (args === null) return;
      await save(args);
      setCreated(args.attemptId);
    },
    created,
    open: (): void => {
      const id = created();
      if (id !== null) game.open({ kind: 'attempt', attemptId: id });
    },
    ...useContentAttemptReplay(newRequest, save, setRequest),
  };
}

export type ContentAttemptRestartTools = ReturnType<
  typeof useContentAttemptRestart
>;

const RESTART_SHORTCUTS = ['r'] as const;

/**
 * Restart beside undo and redo. A person who closed the confirm while the
 * new attempt was still being saved finds the way into it in Restart's
 * place.
 */
export function ContentAttemptRestart(props: {
  tools: ContentAttemptRestartTools;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.tools.created()}
      fallback={
        <Button
          title={t`Restart`}
          icon={RotateCcwIcon}
          intent="neutral"
          variant="outline"
          size="md"
          keyHint="R"
          shortcuts={RESTART_SHORTCUTS}
          disabled={props.disabled}
          onClick={() => props.tools.ask()}
          dataSet={{ testid: 'content-restart' }}
        />
      }
    >
      <Button
        title={t`Open restarted attempt`}
        icon={PlayIcon}
        intent="neutral"
        variant="outline"
        size="md"
        keyHint="R"
        shortcuts={RESTART_SHORTCUTS}
        onClick={() => props.tools.open()}
        dataSet={{ testid: 'content-open-restart' }}
      />
    </Show>
  );
}

export function ContentAttemptReplay(props: {
  tools: ContentAttemptRestartTools;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Play again`}
      icon={RotateCcwIcon}
      intent="neutral"
      variant="outline"
      keyHint="R"
      shortcuts={RESTART_SHORTCUTS}
      disabled={props.tools.replaying()}
      onClick={() => {
        void props.tools.playAgain();
      }}
      dataSet={{ testid: 'content-play-again' }}
    />
  );
}

/**
 * The confirm before a new attempt starts at the beginning. Dismissing its
 * saved outcome puts that attempt on the board: the board then shows what
 * Restart promised, not the earlier attempt.
 */
export function ContentAttemptRestartConfirm(props: {
  tools: Pick<
    ContentAttemptRestartTools,
    'asking' | 'close' | 'restart' | 'open'
  >;
}): JSX.Element {
  return (
    <MutationModal
      visible={props.tools.asking()}
      onClose={() => props.tools.close()}
      title={<Trans>Restart this puzzle?</Trans>}
      message={
        <Trans>
          A new attempt starts at the beginning. Your earlier progress and
          completion stay saved.
        </Trans>
      }
      submitLabel={<Trans>Restart</Trans>}
      successTitle={<Trans>New attempt saved</Trans>}
      operation={props.tools.restart}
      onSuccess={() => props.tools.open()}
      submitDataSet={{ testid: 'content-restart-confirm' }}
      dismissDataSet={{ testid: 'content-restart-dismiss' }}
    />
  );
}
