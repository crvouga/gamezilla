import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

export function useSignOutConfirmationModal(args: {
  signOut: () => Promise<void>;
  signOutConfirmOpen: Accessor<boolean>;
  openSignOutConfirmBase: () => void;
  closeSignOutConfirmBase: () => void;
}): {
  openSignOutConfirm: () => void;
  closeSignOutConfirm: () => void;
  modal: JSX.Element;
} {
  const log = useLogger('auth-sign-out');

  const operation = async () => {
    await args.signOut();
  };

  const onError = (err: Error) => {
    log.error('sign out failed', { error: err.message });
  };

  const modal = (
    <MutationModal
      visible={args.signOutConfirmOpen()}
      onClose={args.closeSignOutConfirmBase}
      title={<Trans>Sign out?</Trans>}
      message={<Trans>You'll be signed out on this device.</Trans>}
      submitLabel={<Trans>Sign out</Trans>}
      variant="destructive"
      operation={operation}
      loadingLabel={<Trans>Signing out…</Trans>}
      successTitle={<Trans>Signed out</Trans>}
      successBody={<Trans>You're signed out on this device.</Trans>}
      errorTitle={<Trans>Couldn't sign out</Trans>}
      onError={onError}
      submitDataSet={{ testid: Handles.authSignOutConfirm }}
      successDataSet={{ testid: Handles.authSignedOut }}
      dismissDataSet={{ testid: Handles.authSignOutDone }}
      dataSet={{ testid: Handles.authSignOutModal }}
    />
  );

  return {
    openSignOutConfirm: args.openSignOutConfirmBase,
    closeSignOutConfirm: args.closeSignOutConfirmBase,
    modal,
  };
}
