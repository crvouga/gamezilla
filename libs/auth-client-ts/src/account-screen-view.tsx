import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  DatabaseIcon,
  SmartphoneIcon,
  Trash2Icon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { AccountSignInAction, SignOutRow } from './account-actions-row';
import type { SignInMethodsView } from './sign-in-methods-section';
import { SignInMethodsSection } from './sign-in-methods-section';
import {
  SignOutEverywhereConfirm,
  SignOutEverywhereRow,
} from './sign-out-everywhere';

const ROW_ICON_SIZE = 'md';

export type AccountScreenViewProps = {
  /** A provider session is on this device; a guest sees only sign-in. */
  readonly signedIn: boolean;
  /** Profile identity block (avatar + username + email). */
  readonly identity?: JSX.Element | undefined;
  readonly canExportData: boolean;
  readonly canDeleteAccount: boolean;
  /** Sign-in methods, shown while signed in. */
  readonly methods: SignInMethodsView;
  /** The sign-in method whose removal is being confirmed. */
  readonly removingMethod: SignInMethodId | null;
  /** The sign-out-everywhere confirmation is open. */
  readonly signingOutEverywhere: boolean;
  readonly onOpenDevices: () => void;
  readonly onOpenPrivacy: () => void;
  /** Opens what deletion removes, where it is confirmed. */
  readonly onOpenDeletion: () => void;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
  /** Connects a provider; rejects with the message its row shows. */
  readonly onConnectMethod: (provider: OauthProviderId) => Promise<void>;
  readonly onRemoveMethod: (method: SignInMethodId) => void;
  readonly onCancelRemoveMethod: () => void;
  /** Removes `removingMethod`; rejects with the message the dialog shows. */
  readonly onConfirmRemoveMethod: () => Promise<void>;
  readonly onSignOutEverywhere: () => void;
  readonly onCancelSignOutEverywhere: () => void;
  /** Ends every session; rejects with the message the dialog shows. */
  readonly onConfirmSignOutEverywhere: () => Promise<void>;
};

function AccountDangerZone(props: {
  readonly onOpenDeletion: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection
      title={<Trans>Danger zone</Trans>}
      description={
        <Trans>Removes your account for good; you confirm first</Trans>
      }
    >
      <MenuRow
        title={t`Delete account`}
        leading={<Trash2Icon size={ROW_ICON_SIZE} tone="destructive" />}
        tone="destructive"
        onClick={() => props.onOpenDeletion()}
        hideChevron
        dataSet={{ testid: 'account-delete' }}
      />
    </MenuSection>
  );
}

type AccountSecurityProps = Pick<
  AccountScreenViewProps,
  'signedIn' | 'onOpenDevices' | 'onSignOut' | 'onSignOutEverywhere'
>;

function AccountSecuritySection(props: AccountSecurityProps): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection
      title={<Trans>Security</Trans>}
      description={<Trans>Where you are signed in</Trans>}
    >
      <MenuRow
        title={t`Devices`}
        caption={t`Installs signed into this account`}
        leading={<SmartphoneIcon />}
        iconTone="info"
        onClick={() => props.onOpenDevices()}
        dataSet={{ testid: Handles.accountDevices }}
      />
      <Show when={props.signedIn}>
        <SignOutRow onOpen={props.onSignOut} />
        <SignOutEverywhereRow onOpen={props.onSignOutEverywhere} />
      </Show>
    </MenuSection>
  );
}

type AccountSignedInProps = Pick<
  AccountScreenViewProps,
  | 'canExportData'
  | 'canDeleteAccount'
  | 'methods'
  | 'removingMethod'
  | 'onOpenPrivacy'
  | 'onOpenDeletion'
  | 'onConnectMethod'
  | 'onRemoveMethod'
  | 'onCancelRemoveMethod'
  | 'onConfirmRemoveMethod'
>;

function AccountDataSection(props: {
  readonly onOpenPrivacy: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection
      title={<Trans>Your data</Trans>}
      description={
        <Trans>A copy of your profile, friends, progress and preferences</Trans>
      }
    >
      <MenuRow
        title={t`Export your data`}
        caption={t`Download a personal-data export`}
        leading={<DatabaseIcon size={ROW_ICON_SIZE} />}
        iconTone="success"
        onClick={() => props.onOpenPrivacy()}
        dataSet={{ testid: 'account-privacy' }}
      />
    </MenuSection>
  );
}

function AccountSignedInSections(props: AccountSignedInProps): JSX.Element {
  return (
    <>
      <SignInMethodsSection
        methods={props.methods}
        removing={props.removingMethod}
        onConnect={props.onConnectMethod}
        onRemove={props.onRemoveMethod}
        onCancelRemove={props.onCancelRemoveMethod}
        onConfirmRemove={props.onConfirmRemoveMethod}
      />
      <Show when={props.methods.status === 'ready'}>
        <Show when={props.canExportData}>
          <AccountDataSection onOpenPrivacy={props.onOpenPrivacy} />
        </Show>
        <Show when={props.canDeleteAccount}>
          <AccountDangerZone onOpenDeletion={props.onOpenDeletion} />
        </Show>
      </Show>
    </>
  );
}

/**
 * `/more/account`, presentational: sign-in methods, security (devices and
 * Sign out for this device), the data export entry, and a danger zone at
 * the foot (Delete account); each sign-out spells
 * out its scope and asks first. A guest sees devices (which asks them to
 * sign in) and Sign in only. `AccountScreen` wires it to the session and
 * auth port.
 */
export function AccountScreenView(props: AccountScreenViewProps): JSX.Element {
  return (
    <MenuScreen
      screenId="account"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Settings</Trans>, href: '/more' },
        { name: <Trans>Account</Trans> },
      ]}
    >
      {props.identity}
      <Show when={props.signedIn ? 'member' : 'guest'} keyed>
        {(session) => (
          <>
            <Show when={session === 'guest'}>
              <AccountSignInAction onSignIn={props.onSignIn} />
            </Show>
            <AccountSecuritySection
              signedIn={session === 'member'}
              onOpenDevices={props.onOpenDevices}
              onSignOut={props.onSignOut}
              onSignOutEverywhere={props.onSignOutEverywhere}
            />
          </>
        )}
      </Show>
      <Show when={props.signedIn}>
        <AccountSignedInSections
          canExportData={props.canExportData}
          canDeleteAccount={props.canDeleteAccount}
          methods={props.methods}
          removingMethod={props.removingMethod}
          onOpenPrivacy={props.onOpenPrivacy}
          onOpenDeletion={props.onOpenDeletion}
          onConnectMethod={props.onConnectMethod}
          onRemoveMethod={props.onRemoveMethod}
          onCancelRemoveMethod={props.onCancelRemoveMethod}
          onConfirmRemoveMethod={props.onConfirmRemoveMethod}
        />
      </Show>
      <Show when={props.signedIn}>
        <SignOutEverywhereConfirm
          confirming={props.signingOutEverywhere}
          onClose={props.onCancelSignOutEverywhere}
          onConfirm={props.onConfirmSignOutEverywhere}
        />
      </Show>
    </MenuScreen>
  );
}
