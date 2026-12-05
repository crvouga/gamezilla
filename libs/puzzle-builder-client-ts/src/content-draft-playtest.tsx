import { startPuzzlePlaytestMutation } from '@libs/game-puzzle-shared-ts/start-playtest-mutation';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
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
import { Show } from 'solid-js';

type DraftPlaytestProps = {
  documentId: string;
  writer: ReturnType<typeof useContentDraftSave>;
  /** The playtest is the draft's one next step: filled. */
  next?: boolean | undefined;
  /** A finished playtest already proves this copy: offered again. */
  again?: boolean | undefined;
  disabled: boolean;
  /** The playtest started in this builder, if any. */
  attemptId: string | null;
  onStarted: (attemptId: string) => void;
};

function usePlaytestLabels(props: DraftPlaytestProps): MutationButtonLabels {
  const { t } = useLingui();
  return {
    get idle() {
      return props.again === true && props.next !== true
        ? t`Playtest again`
        : t`Start playtest`;
    },
    get loading() {
      return t`Preparing…`;
    },
    get success() {
      return t`Playtest ready`;
    },
    get error() {
      return t`Try playtesting again`;
    },
  };
}

function usePlaytestStart(props: DraftPlaytestProps) {
  const { t } = useLingui();
  const game = useContentGame();
  const mutations = useMutationClient();
  const createId = useCreateId();
  return useMutationButton({
    operation: async () => {
      await props.writer.save();
      if (props.writer.dirty())
        throw new Error(
          t`Keep the current changes before playtesting. Try saving again.`
        );
      const id = createId();
      const result = await mutations.mutate(
        startPuzzlePlaytestMutation(game.catalog),
        {
          documentId: props.documentId,
          draftId: props.writer.draftId(),
          attemptId: id,
          positionId: createId(),
        }
      );
      if (!result.ok)
        throw new Error(
          result.failures[0]?.message ??
            t`Complete the required details and start the playtest again.`
        );
      props.onStarted(id);
    },
    labels: usePlaytestLabels(props),
    get disabled() {
      return (
        props.disabled ||
        game.client.authoring?.readable?.(props.writer.body().definition) ===
          false
      );
    },
  });
}

function PlaytestError(props: {
  error: () => Error | null | undefined;
  retry: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.error()}>
      {(error) => (
        <ErrorState
          variant="compact"
          title={t`The playtest could not start`}
          body={error().message}
          retry={{
            onClick: () => {
              props.retry();
            },
          }}
        />
      )}
    </Show>
  );
}

function OpenPlaytestButton(props: { attemptId: string | null }): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  return (
    <Show when={props.attemptId}>
      {(id) => (
        <Button
          title={t`Open playtest`}
          intent="neutral"
          variant="outline"
          onClick={() => game.open({ kind: 'attempt', attemptId: id() })}
          dataSet={{ testid: 'content-open-playtest' }}
        />
      )}
    </Show>
  );
}

/**
 * Starting a private playtest of the working copy, then the way into it.
 * The builder keeps the started playtest (`attemptId`), so "Open playtest"
 * is still offered when the publish screen is opened again.
 */
export function ContentDraftPlaytest(props: DraftPlaytestProps): JSX.Element {
  const start = usePlaytestStart(props);
  return (
    <StackVertical gap="sm">
      <Button
        {...start.buttonProps}
        intent={props.next === true ? 'primary' : 'neutral'}
        variant={props.next === true ? 'solid' : 'outline'}
        size={props.next === true ? 'md' : 'sm'}
        dataSet={{ testid: 'content-start-playtest' }}
      />
      <PlaytestError error={start.error} retry={() => void start.run()} />
      <OpenPlaytestButton attemptId={props.attemptId} />
    </StackVertical>
  );
}
