import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { MutationModalProps } from '@pkgs/ui-root-client-ts/mutation-modal';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';

export type LeaveSpaceConfirmModalProps = {
  visible: boolean;
  onClose: () => void;
  /** Runs the leave-membership write; the wait and the outcome are dialogs of their own. */
  operation: () => Promise<void>;
  /** Optional hook after the user dismisses the success dialog. Prefer staying on screen. */
  onSuccess?: (() => void) | undefined;
  /** Host leave stops the space for everyone (I4); the copy says so. */
  asHost?: boolean;
  /** The space's name, so the question says which space it is about. */
  spaceName?: string | undefined;
};

type LeaveSpaceCopy = Pick<
  MutationModalProps,
  | 'message'
  | 'submitLabel'
  | 'variant'
  | 'loadingLabel'
  | 'successTitle'
  | 'successBody'
  | 'errorTitle'
>;

function LeaveSpaceTitle(props: {
  readonly asHost: boolean;
  readonly spaceName: string | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.asHost}
      fallback={
        <Show
          when={props.spaceName}
          fallback={<Trans>Leave this space?</Trans>}
        >
          {(name) => <Trans>Leave {name()}?</Trans>}
        </Show>
      }
    >
      <Show when={props.spaceName} fallback={<Trans>Stop this space?</Trans>}>
        {(name) => <Trans>Stop {name()}?</Trans>}
      </Show>
    </Show>
  );
}

function memberLeaveCopy(): LeaveSpaceCopy {
  return {
    message: (
      <Trans>
        You'll leave on all your devices. You can join again while the space is
        live.
      </Trans>
    ),
    submitLabel: <Trans>Leave space</Trans>,
    variant: 'default',
    loadingLabel: <Trans>Leaving…</Trans>,
    successTitle: <Trans>You left the space</Trans>,
    successBody: (
      <Trans>You can join again from Spaces or the link while it's live.</Trans>
    ),
    errorTitle: <Trans>Couldn't leave space</Trans>,
  };
}

function hostEndCopy(): LeaveSpaceCopy {
  return {
    message: (
      <Trans>
        Everyone in it leaves and the space stops. It stays under Stopped
        spaces, but nobody can join it again.
      </Trans>
    ),
    submitLabel: <Trans>Stop space</Trans>,
    variant: 'destructive',
    loadingLabel: <Trans>Stopping space…</Trans>,
    successTitle: <Trans>Space stopped</Trans>,
    successBody: <Trans>Everyone in it is back in Spaces.</Trans>,
    errorTitle: <Trans>Couldn't stop space</Trans>,
  };
}

/** Confirm-leave shell (space-agnostic; action wiring lives at the call site). */
export function LeaveSpaceConfirmModal(
  props: LeaveSpaceConfirmModalProps
): JSX.Element {
  const [confirmedAsHost, setConfirmedAsHost] = createSignal<boolean>();
  createEffect(
    () => props.visible,
    (visible) => {
      if (!visible) setConfirmedAsHost(undefined);
    }
  );
  const operation = (): Promise<void> => {
    setConfirmedAsHost(props.asHost ?? false);
    return props.operation();
  };
  const onSuccess = (): void => {
    props.onSuccess?.();
  };
  const asHost = () => confirmedAsHost() ?? props.asHost ?? false;
  const copy = (): LeaveSpaceCopy =>
    asHost() ? hostEndCopy() : memberLeaveCopy();
  return (
    <MutationModal
      visible={props.visible}
      onClose={props.onClose}
      title={<LeaveSpaceTitle asHost={asHost()} spaceName={props.spaceName} />}
      message={copy().message}
      submitLabel={copy().submitLabel}
      variant={copy().variant}
      operation={operation}
      onSuccess={onSuccess}
      successCue="space-left"
      loadingLabel={copy().loadingLabel}
      successTitle={copy().successTitle}
      successBody={copy().successBody}
      errorTitle={copy().errorTitle}
      stackId="leave-space-confirm"
      submitDataSet={{ testid: Handles.spaceLeaveConfirm }}
      dismissDataSet={{ testid: Handles.spaceMutationDismiss }}
    />
  );
}
