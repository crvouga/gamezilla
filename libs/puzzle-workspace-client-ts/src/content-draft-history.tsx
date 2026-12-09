import type { DraftEditDirection } from '@libs/puzzle-draft-client-ts/draft-edit-history';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import type { DraftEditHistoryTools } from '@libs/puzzle-draft-client-ts/use-draft-edit-history';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { RedoIcon, UndoIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';

type HistoryProps = {
  writer: ReturnType<typeof useContentDraftSave>;
  history: DraftEditHistoryTools;
  disabled: boolean;
};

function useDraftEditStep(props: HistoryProps, direction: DraftEditDirection) {
  const { t } = useLingui();
  return useMutationButton({
    operation: async () => {
      await props.writer.save();
      if (props.writer.dirty())
        throw new Error(t`Keep the current changes first. Try saving again.`);
      props.writer.adopt(
        await props.history.step(direction, props.writer.draftId())
      );
    },
    labels:
      direction === 'undo'
        ? {
            get idle() {
              return t`Undo`;
            },
            get loading() {
              return t`Undoing…`;
            },
            get error() {
              return t`Couldn't undo the edit`;
            },
          }
        : {
            get idle() {
              return t`Redo`;
            },
            get loading() {
              return t`Redoing…`;
            },
            get error() {
              return t`Couldn't redo the edit`;
            },
          },
    get disabled() {
      return (
        props.disabled ||
        !props.history.choices(props.writer.draftId())[direction]
      );
    },
  });
}

/**
 * Undo and redo of this session's draft edits; each keeps a new draft copy.
 * Small ghost buttons with their icons, side by side in the board's command
 * bar under the stage, on a phone too; one that cannot run is disabled,
 * never removed, so the bar never shifts. A failed step says so in a toast
 * with its retry.
 */
export function ContentDraftHistory(props: HistoryProps): JSX.Element {
  const undo = useDraftEditStep(props, 'undo');
  const redo = useDraftEditStep(props, 'redo');
  return (
    <StackHorizontal gap="sm" wrap>
      <Button
        {...undo.buttonProps}
        intent="neutral"
        variant="ghost"
        size="sm"
        startIcon={<UndoIcon size="sm" />}
        dataSet={{ testid: 'content-undo-draft-edit' }}
      />
      <Button
        {...redo.buttonProps}
        intent="neutral"
        variant="ghost"
        size="sm"
        startIcon={<RedoIcon size="sm" />}
        dataSet={{ testid: 'content-redo-draft-edit' }}
      />
    </StackHorizontal>
  );
}
