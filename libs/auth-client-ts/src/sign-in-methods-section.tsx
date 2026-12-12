import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';

import { AccountSyncErrorNotice } from './account-sync-error-notice';
import { providerName } from './auth-flow-messages';
import {
  RemoveMethodControl,
  SignInMethodIcon,
  SignInMethodRow,
} from './sign-in-method-row';
import { UnlinkMethodModal } from './unlink-method-modal';
import type { LinkedIdentity } from './use-linked-identities';

export type SignInMethodsView = {
  readonly status: 'loading' | 'ready';
  readonly syncFailed: boolean;
  readonly identities: readonly LinkedIdentity[];
  readonly providers: readonly OauthProviderId[];
};

export type SignInMethodsSectionProps = {
  readonly methods: SignInMethodsView;
  /** The method whose removal is being confirmed. */
  readonly removing: SignInMethodId | null;
  /** Connects a provider; rejects with the message its row shows. */
  readonly onConnect: (provider: OauthProviderId) => Promise<void>;
  readonly onRemove: (method: SignInMethodId) => void;
  readonly onCancelRemove: () => void;
  /** Removes `removing`; rejects with the message the dialog shows. */
  readonly onConfirmRemove: () => Promise<void>;
};

export function SignInMethodsSection(
  props: SignInMethodsSectionProps
): JSX.Element {
  const identities = () => props.methods.identities;
  const removable = () => identities().length > 1;
  return (
    <StackVertical gap="md" testId={Handles.accountSignInMethods}>
      <AccountSyncErrorNotice failed={props.methods.syncFailed}>
        <Trans>
          Couldn't reach the server yet, so your sign-in methods may be missing.
        </Trans>
      </AccountSyncErrorNotice>
      <Show
        when={props.methods.status === 'ready'}
        fallback={<MethodsArriving providers={props.methods.providers} />}
      >
        <MenuSection
          title={<Trans>Sign-in methods</Trans>}
          description={<Trans>How you sign in</Trans>}
          footer={<RemoveMethodFooter removable={removable()} />}
          footerInside
        >
          <Show when={identities().find((row) => row.provider === 'email')}>
            {(identity) => (
              <EmailMethodRow
                identity={identity()}
                removable={removable()}
                onRemove={() => props.onRemove('email')}
              />
            )}
          </Show>
          <For each={props.methods.providers}>
            {(provider) => (
              <SignInMethodRow
                provider={provider}
                identity={
                  identities().find((row) => row.provider === provider) ?? null
                }
                removable={removable()}
                onRemove={props.onRemove}
                onConnect={props.onConnect}
              />
            )}
          </For>
        </MenuSection>
      </Show>
      <UnlinkMethodModal
        provider={props.removing}
        onClose={props.onCancelRemove}
        onConfirm={props.onConfirmRemove}
      />
    </StackVertical>
  );
}

/**
 * The methods card while the linked methods are read: one row per offered
 * provider, without the remove/connect note (nothing is known yet). Email is
 * left out: it only ever shows once linked.
 */
function MethodsArriving(props: {
  readonly providers: readonly OauthProviderId[];
}): JSX.Element {
  const { i18n } = useLingui();
  return (
    <MenuSection
      title={<Trans>Sign-in methods</Trans>}
      description={<Trans>How you sign in</Trans>}
    >
      <For each={props.providers}>
        {(method) => (
          <MenuRow
            title={providerName(i18n(), method)}
            caption={<Trans>Loading sign-in methods…</Trans>}
            leading={<SignInMethodIcon method={method} />}
            hideChevron
          />
        )}
      </For>
    </MenuSection>
  );
}

function RemoveMethodFooter(props: {
  readonly removable: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.removable}
      fallback={
        <Trans>
          Your account needs at least one way to sign in. Connect another before
          removing this one.
        </Trans>
      }
    >
      <Trans>
        Removing a method stops it signing in to this account. You can connect
        it again later.
      </Trans>
    </Show>
  );
}

/**
 * The email method's row. Email sign-in exists for Synthetic Users only, so
 * the row shows only once an email address is linked: a person's account
 * never lists an email method it cannot connect.
 */
function EmailMethodRow(props: {
  readonly identity: LinkedIdentity;
  readonly removable: boolean;
  readonly onRemove: () => void;
}): JSX.Element {
  const { i18n } = useLingui();
  return (
    <MenuRow
      title={providerName(i18n(), 'email')}
      caption={props.identity.email ?? ''}
      leading={<SignInMethodIcon method="email" />}
      hideChevron
      trailing={
        <RemoveMethodControl
          method="email"
          removable={props.removable}
          onRemove={props.onRemove}
        />
      }
      dataSet={{
        testid: Handles.accountSignInMethod('email'),
        sensitive: 'true',
      }}
    />
  );
}
