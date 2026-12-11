import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';

export type SignOutConfirmationModalProps = {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly signOut: () => Promise<void>;
};

/** Confirms signing this device out, and says how it went. */
export function SignOutConfirmationModal(
  props: SignOutConfirmationModalProps
): JSX.Element {
  const log = useLogger('auth-sign-out');

  const operation = async () => {
    await props.signOut();
  };

  const onError = (err: Error) => {
    log.error('sign out failed', { error: err.message });
  };

  return (
    <MutationModal
      visible={props.visible}
      onClose={props.onClose}
      title={<Trans>Sign out?</Trans>}
      message={<Trans>You'll be signed out on this device.</Trans>}
      submitLabel={<Trans>Sign out</Trans>}
      variant="destructive"
      operation={operation}
      loadingLabel={<Trans>Signing out…</Trans>}
      successTitle={<Trans>Signed out</Trans>}
      successBody={<Trans>You're signed out on this device.</Trans>}
      errorTitle={<Trans>Sign-out failed</Trans>}
      onError={onError}
      submitDataSet={{ testid: Handles.authSignOutConfirm }}
      successDataSet={{ testid: Handles.authSignedOut }}
      dismissDataSet={{ testid: Handles.authSignOutDone }}
      dataSet={{ testid: Handles.authSignOutModal }}
    />
  );
}
