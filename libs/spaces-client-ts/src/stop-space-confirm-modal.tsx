import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type StopSpaceConfirmModalProps = {
  visible: boolean;
  onClose: () => void;
  /** Runs the stop-space write; the wait and the outcome are dialogs of their own. */
  operation: () => Promise<void>;
  /** Optional hook after the user dismisses the success dialog. Prefer staying on screen. */
  onSuccess?: (() => void) | undefined;
  /** The space's name, so the question says which space it stops. */
  spaceName?: string | undefined;
};

/** Confirm-stop shell (space-agnostic; action wiring lives at the call site). */
export function StopSpaceConfirmModal(
  props: StopSpaceConfirmModalProps
): JSX.Element {
  const onSuccess = (): void => {
    props.onSuccess?.();
  };
  return (
    <MutationModal
      visible={props.visible}
      onClose={props.onClose}
      title={
        <Show when={props.spaceName} fallback={<Trans>Stop this space?</Trans>}>
          {(name) => <Trans>Stop {name()}?</Trans>}
        </Show>
      }
      message={
        <Trans>
          Everyone in it leaves and the space stops. It stays under Stopped
          spaces, but nobody can join it again.
        </Trans>
      }
      submitLabel={<Trans>Stop space</Trans>}
      variant="destructive"
      successCue="delete"
      operation={() => props.operation()}
      onSuccess={onSuccess}
      loadingLabel={<Trans>Stopping space…</Trans>}
      successTitle={<Trans>Space stopped</Trans>}
      successBody={<Trans>Everyone in it is back in Spaces.</Trans>}
      errorTitle={<Trans>Couldn't stop space</Trans>}
      stackId="stop-space-confirm"
      submitDataSet={{ testid: Handles.spaceStopConfirm }}
      dismissDataSet={{ testid: Handles.spaceMutationDismiss }}
    />
  );
}
