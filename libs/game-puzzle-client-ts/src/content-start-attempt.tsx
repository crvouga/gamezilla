import { chooseAttemptOpening } from '@libs/game-puzzle-shared-ts/attempt-opening';
import { startPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/start-attempt-mutation';
import { DenialSurface } from '@libs/permissions-client-ts/denial-surface';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import {
  type MutationButtonLabels,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
import { useContentGame } from './content-game-context';
import { useContentLibraryState } from './content-library-context';
import { useContentPackChoiceReady } from './use-content-pack-choice-ready';

function useStartLabels(): MutationButtonLabels {
  const { t } = useLingui();
  return {
    get idle() {
      return t`Start a new attempt`;
    },
    get loading() {
      return t`Starting…`;
    },
    get success() {
      return t`Attempt saved`;
    },
    get error() {
      return t`Try starting again`;
    },
  };
}

/**
 * Continue the saved attempt at a published puzzle, or start a new one;
 * whichever comes first for the person is the one filled command.
 */
export function ContentStartAttempt(props: {
  revisionId: string;
  packRevisionId: string | null;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  const data = useContentLibraryState();
  const mutations = useMutationClient();
  const createId = useCreateId();
  const decision = useDecision(PERMISSION.puzzlesPlay);
  const choiceReady = useContentPackChoiceReady(
    () => props.revisionId,
    () => props.packRevisionId
  );
  const [created, setCreated] = createSignal<string | null>(null);
  const resumable = createMemo(() => {
    const opening = chooseAttemptOpening({
      content: data.content(),
      play: data.play(),
      game: game.content,
      revisionId: props.revisionId,
      packRevisionId: props.packRevisionId,
    });
    return opening.kind === 'resume' ? opening.attemptId : undefined;
  });
  const selected = () => created() ?? resumable();
  const start = useMutationButton({
    operation: async () => {
      const attemptId = createId();
      const result = await mutations.mutate(
        startPuzzleAttemptMutation(game.catalog),
        {
          revisionId: props.revisionId,
          packRevisionId: props.packRevisionId,
          attemptId,
          positionId: createId(),
        }
      );
      if (!result.ok)
        throw new Error(
          result.failures[0]?.message ??
            t`The attempt could not be saved. Try starting again.`
        );
      setCreated(attemptId);
    },
    labels: useStartLabels(),
    get disabled() {
      return props.disabled || !choiceReady();
    },
  });
  return (
    <Show
      when={decision().allowed}
      fallback={<DenialSurface decision={decision()} />}
    >
      <StackVertical gap="md">
        <Show when={selected()}>
          {(id) => (
            <Button
              title={t`Continue saved attempt`}
              fullWidth
              onClick={() => game.open({ kind: 'attempt', attemptId: id() })}
              dataSet={{ testid: 'content-continue-attempt' }}
            />
          )}
        </Show>
        <Button
          {...start.buttonProps}
          intent={selected() === undefined ? 'primary' : 'neutral'}
          variant={selected() === undefined ? 'solid' : 'outline'}
          fullWidth
          dataSet={{ testid: 'content-start-attempt' }}
        />
        <Show when={start.error()}>
          {(error) => (
            <ErrorState
              variant="compact"
              title={t`The attempt was not started`}
              body={error().message}
              retry={{
                onClick: () => {
                  void start.run();
                },
              }}
            />
          )}
        </Show>
      </StackVertical>
    </Show>
  );
}
