import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type EndSpaceConfirmModalProps = {
  visible: boolean;
  onClose: () => void;
  /** Runs the end-space write; the wait and the outcome are dialogs of their own. */
  operation: () => Promise<void>;
  /** Optional hook after the user dismisses the success dialog. Prefer staying on screen. */
  onSuccess?: (() => void) | undefined;
  /** The space's name, so the question says which space it ends. */
  spaceName?: string | undefined;
};

/** Confirm-end shell (space-agnostic; action wiring lives at the call site). */
export function EndSpaceConfirmModal(
  props: EndSpaceConfirmModalProps
): JSX.Element {
  const onSuccess = (): void => {
    props.onSuccess?.();
  };
  return (
    <MutationModal
      visible={props.visible}
      onClose={props.onClose}
      title={
        <Show when={props.spaceName} fallback={<Trans>End this space?</Trans>}>
          {(name) => <Trans>End {name()}?</Trans>}
        </Show>
      }
      message={
        <Trans>
          Everyone in it leaves and the space closes for good. This can't be
          undone.
        </Trans>
      }
      submitLabel={<Trans>End space</Trans>}
      variant="destructive"
      successCue="delete"
      operation={() => props.operation()}
      onSuccess={onSuccess}
      loadingLabel={<Trans>Ending space…</Trans>}
      successTitle={<Trans>Space ended</Trans>}
      successBody={<Trans>Everyone in it is back in Spaces.</Trans>}
      errorTitle={<Trans>Couldn't end space</Trans>}
      stackId="end-space-confirm"
      submitDataSet={{ testid: Handles.spaceEndConfirm }}
      dismissDataSet={{ testid: Handles.spaceMutationDismiss }}
    />
  );
}
