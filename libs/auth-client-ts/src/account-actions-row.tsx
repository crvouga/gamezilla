import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { LogOutIcon } from '@pkgs/ui-root-client-ts/icons';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import type { JSX } from '@solidjs/web';

const ROW_ICON_SIZE = 'md';

/** A guest's way into an account: what signing in keeps, then Sign in. */
export function AccountSignInAction(props: {
  readonly onSignIn: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <EmptyState
      variant="compact"
      icon={ProfileArt}
      title={<Trans>Sign in to your account</Trans>}
      body={
        <Trans>
          Keep your games, friends and progress on every device you use.
        </Trans>
      }
      action={{
        label: t`Sign in`,
        onClick: () => props.onSignIn(),
        dataSet: { testid: Handles.accountSignIn },
      }}
    />
  );
}

/**
 * Sign out of this device: a calm row in the Security panel, like every
 * other account choice. It only opens the confirmation, which carries the
 * destructive tone.
 */
export function SignOutRow(props: {
  readonly onOpen: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuRow
      title={t`Sign out`}
      caption={t`This device only`}
      leading={<LogOutIcon size={ROW_ICON_SIZE} />}
      onClick={() => props.onOpen()}
      hideChevron
      dataSet={{ testid: Handles.accountSignOut }}
    />
  );
}
