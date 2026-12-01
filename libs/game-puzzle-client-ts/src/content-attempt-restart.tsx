import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import { restartPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/restart-attempt-mutation';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, Show } from 'solid-js';
import { useContentGame } from './content-game-context';

type RestartRequest = {
  readonly earlierAttemptId: string;
  readonly attemptId: string;
  readonly positionId: string;
};

export function useContentAttemptRestart(attempt: Accessor<ContentAttempt>) {
  const { t } = useLingui();
  const game = useContentGame();
  const mutations = useMutationClient();
  const createId = useCreateId();
  const [request, setRequest] = createSignal<RestartRequest | null>(null);
  const [created, setCreated] = createSignal<string | null>(null);
  const restart = async (): Promise<void> => {
    const args = request();
    if (args === null) return;
    const result = await mutations.mutate(
      restartPuzzleAttemptMutation(game.catalog),
      args
    );
    if (!result.ok)
      throw new Error(
        result.failures[0]?.message ??
          t`A new attempt could not be saved. Your earlier attempt is still here. Try again.`
      );
    setCreated(args.attemptId);
  };
  return {
    ask: (): void => {
      setRequest({
        earlierAttemptId: attempt().id,
        attemptId: createId(),
        positionId: createId(),
      });
    },
    asking: () => request() !== null,
    close: (): void => {
      setRequest(null);
    },
    restart,
    created,
    open: (): void => {
      const id = created();
      if (id !== null) game.open({ kind: 'attempt', attemptId: id });
    },
    playAgain: async (): Promise<void> => {
      const args: RestartRequest = {
        earlierAttemptId: attempt().id,
        attemptId: createId(),
        positionId: createId(),
      };
      setRequest(args);
      try {
        await restart();
      } catch {
        return;
      }
      setRequest(null);
      game.open({ kind: 'attempt', attemptId: args.attemptId });
    },
  };
}

export type ContentAttemptRestartTools = ReturnType<
  typeof useContentAttemptRestart
>;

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
          intent="neutral"
          variant="outline"
          size="md"
          disabled={props.disabled}
          onClick={() => props.tools.ask()}
          dataSet={{ testid: 'content-restart' }}
        />
      }
    >
      <Button
        title={t`Open restarted attempt`}
        intent="neutral"
        variant="outline"
        size="md"
        onClick={() => props.tools.open()}
        dataSet={{ testid: 'content-open-restart' }}
      />
    </Show>
  );
}

/**
 * Once solved, the way to play the puzzle again from the start, with no
 * confirm: nothing is lost. A restart that could not be saved leaves the
 * restart confirm open, with its retry.
 */
export function ContentAttemptReplay(props: {
  tools: ContentAttemptRestartTools;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Play again`}
      intent="neutral"
      variant="outline"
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
  tools: ContentAttemptRestartTools;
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
