import type { I18n } from '@lingui/core';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';
import { isOauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import { useAuthClientPort } from './auth-client-provider';
import { authFlowErrorMessage } from './auth-flow-messages';
import type { SignInCapabilities } from './sign-in-capabilities-context';
import { useSignInCapabilities } from './sign-in-capabilities-context';
import type { SignInMethodsView } from './sign-in-methods-section';
import { useFirstSyncFailed } from './use-first-sync-failed';
import { useIdentityRefresh } from './use-identity-refresh';
import type { LinkedIdentity } from './use-linked-identities';
import { useLinkedIdentities } from './use-linked-identities';

type LinguiI18n = Accessor<I18n>;

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function signInProviderOptions(
  capabilities: SignInCapabilities,
  identities: readonly LinkedIdentity[]
): readonly OauthProviderId[] {
  const enabled = [
    ...(capabilities.google ? (['google'] as const) : []),
    ...(capabilities.apple ? (['apple'] as const) : []),
  ];
  const extra = identities
    .map((row) => row.provider)
    .filter(isOauthProviderId)
    .filter((provider) => !enabled.includes(provider));
  return [...enabled, ...extra];
}

async function linkProviderWithMessage(
  port: AuthClientPort,
  i18n: LinguiI18n,
  provider: OauthProviderId
): Promise<void> {
  try {
    await port.linkProvider(provider);
  } catch (error) {
    throw new Error(authFlowErrorMessage(i18n(), asError(error)));
  }
}

export type SignInMethods = {
  readonly view: Accessor<SignInMethodsView>;
  readonly removing: Accessor<SignInMethodId | null>;
  readonly connect: (provider: OauthProviderId) => Promise<void>;
  readonly remove: (method: SignInMethodId) => void;
  readonly cancelRemove: () => void;
  readonly confirmRemove: () => Promise<void>;
};

export function useSignInMethods(signedIn: Accessor<boolean>): SignInMethods {
  const { i18n } = useLingui();
  const capabilities = useSignInCapabilities();
  const port = useAuthClientPort();
  const linked = useLinkedIdentities();
  const syncFailed = useFirstSyncFailed();
  const refresh = useIdentityRefresh();
  const log = useLogger('auth-unlink');
  const [removing, setRemoving] = createSignal<SignInMethodId | null>(null);
  const providers = createMemo<readonly OauthProviderId[]>(() =>
    signInProviderOptions(capabilities, linked.identities())
  );
  createEffect(
    () => signedIn(),
    (isSignedIn) => {
      if (isSignedIn) void port.prepareLink().catch(() => undefined);
    }
  );
  const unlink = async (): Promise<void> => {
    const provider = removing();
    if (provider === null) return;
    try {
      await port.unlinkProvider(provider);
    } catch (error) {
      throw new Error(authFlowErrorMessage(i18n(), asError(error)));
    }
    await refresh();
  };
  const view = createMemo(
    (): SignInMethodsView => ({
      status: linked.isLoading() ? 'loading' : 'ready',
      syncFailed: syncFailed(),
      identities: linked.identities(),
      providers: providers(),
    })
  );
  return {
    view,
    removing,
    connect: (provider) => linkProviderWithMessage(port, i18n, provider),
    remove: setRemoving,
    cancelRemove: () => setRemoving(null),
    confirmRemove: async () => {
      try {
        await unlink();
      } catch (error) {
        log.warn('unlink failed', { error: asError(error).message });
        throw error;
      }
    },
  };
}
