import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { BrandIcon } from '@pkgs/ui-root-client-ts/brand-icon';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { MailIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { providerName } from './auth-flow-messages';
import type { LinkedIdentity } from './use-linked-identities';

const ICON_SIZE = 'md';

/** A sign-in method's mark: the provider's brand, or a letter for email. */
export function SignInMethodIcon(props: {
  readonly method: SignInMethodId;
}): JSX.Element {
  return (
    <Show
      when={props.method !== 'email' && props.method}
      fallback={<MailIcon size={ICON_SIZE} />}
    >
      {(provider) => <BrandIcon name={provider()} size={ICON_SIZE} />}
    </Show>
  );
}

function AddressCaption(props: {
  readonly identity: LinkedIdentity;
}): JSX.Element {
  return (
    <Show
      when={props.identity.isPrivateEmail}
      fallback={<>{props.identity.email ?? ''}</>}
    >
      <Show
        when={props.identity.emailForwarding}
        fallback={<Trans>Hidden email · forwarding is off</Trans>}
      >
        <Trans>Hidden email ({props.identity.email ?? ''})</Trans>
      </Show>
    </Show>
  );
}

function ConnectableMethodRow(props: {
  readonly provider: OauthProviderId;
  readonly onConnect: (provider: OauthProviderId) => Promise<void>;
}): JSX.Element {
  const { i18n, t } = useLingui();
  const connect: UseMutationButtonResult = useMutationButton({
    operation: () => props.onConnect(props.provider),
    get labels() {
      return {
        idle: t`Connect`,
        loading: t`Connecting…`,
        error: connect.error()?.message ?? t`Couldn't connect`,
      };
    },
  });
  return (
    <MenuRow
      title={providerName(i18n(), props.provider)}
      caption={
        <P variant="inherit">
          <Trans>Not connected</Trans>
        </P>
      }
      leading={<SignInMethodIcon method={props.provider} />}
      hideChevron
      trailing={
        <Button
          {...connect.buttonProps}
          variant="outline"
          size="sm"
          dataSet={{ testid: Handles.accountLinkProvider(props.provider) }}
        />
      }
      dataSet={{ testid: Handles.accountSignInMethod(props.provider) }}
    />
  );
}

/**
 * The trailing end of a linked method's row: Remove while the account has
 * another way to sign in; otherwise a neutral "Only sign-in" tag that says
 * why it stays, instead of a button that looks pressable and does nothing.
 */
export function RemoveMethodControl(props: {
  readonly method: SignInMethodId;
  readonly removable: boolean;
  readonly onRemove: () => void;
}): JSX.Element {
  const { i18n, t } = useLingui();
  return (
    <Show
      when={props.removable}
      fallback={
        <StackVertical justify="center">
          <Badge
            label={t`Only sign-in`}
            intent="neutral"
            dataSet={{ testid: Handles.accountUnlinkProvider(props.method) }}
          />
        </StackVertical>
      }
    >
      <Button
        title={t`Remove`}
        aria-label={t`Remove ${providerName(i18n(), props.method)} sign-in`}
        variant="ghost"
        intent="danger"
        size="sm"
        onClick={() => props.onRemove()}
        dataSet={{ testid: Handles.accountUnlinkProvider(props.method) }}
      />
    </Show>
  );
}

function LinkedMethodRow(props: {
  readonly provider: OauthProviderId;
  readonly identity: LinkedIdentity;
  readonly removable: boolean;
  readonly onRemove: (provider: OauthProviderId) => void;
}): JSX.Element {
  const { i18n } = useLingui();
  return (
    <MenuRow
      title={providerName(i18n(), props.provider)}
      caption={<AddressCaption identity={props.identity} />}
      leading={<SignInMethodIcon method={props.provider} />}
      hideChevron
      trailing={
        <RemoveMethodControl
          method={props.provider}
          removable={props.removable}
          onRemove={() => props.onRemove(props.provider)}
        />
      }
      dataSet={{
        testid: Handles.accountSignInMethod(props.provider),
        sensitive: 'true',
      }}
    />
  );
}

export function SignInMethodRow(props: {
  readonly provider: OauthProviderId;
  readonly identity: LinkedIdentity | null;
  /** False for the account's only method: it cannot be removed. */
  readonly removable: boolean;
  readonly onRemove: (provider: OauthProviderId) => void;
  /** Connects the provider; rejects with the message the row shows. */
  readonly onConnect: (provider: OauthProviderId) => Promise<void>;
}): JSX.Element {
  return (
    <Show
      when={props.identity}
      fallback={
        <ConnectableMethodRow
          provider={props.provider}
          onConnect={props.onConnect}
        />
      }
    >
      {(identity) => (
        <LinkedMethodRow
          provider={props.provider}
          identity={identity()}
          removable={props.removable}
          onRemove={props.onRemove}
        />
      )}
    </Show>
  );
}
