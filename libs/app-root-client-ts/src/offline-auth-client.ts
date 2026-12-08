import { sharePendingSignupUsername } from '@libs/auth-shared-ts/pending-signup-username';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { AuthSessionStore } from '@pkgs/auth-root-shared-ts/auth-session-state';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import type { OfflineNetworkController } from './offline-network-controller';
import { offlineNetworkError } from './offline-network-http';

function offlineSession(
  offline: OfflineNetworkController,
  inner: AuthSessionStore
): AuthSessionStore {
  return {
    getSnapshot: inner.getSnapshot,
    subscribe: inner.subscribe,
    refresh: () =>
      offline.isOffline()
        ? Promise.reject(offlineNetworkError())
        : inner.refresh(),
  };
}

export function createOfflineAuthClient(
  offline: OfflineNetworkController,
  inner: AuthClientPort,
  canConnect: () => boolean,
  waitUntilConnectable: () => Promise<void>
): AuthClientPort {
  const requireOnline = async <T>(work: () => Promise<T>): Promise<T> => {
    if (offline.isOffline()) throw offlineNetworkError();
    if (!canConnect())
      throw new HttpNetworkError(
        'This choice needs a connection. Work online or wait for the connection to return.'
      );
    return await work();
  };
  const client: AuthClientPort = {
    provider: inner.provider,
    session: offlineSession(offline, inner.session),
    signIn: (provider, options) =>
      requireOnline(() => inner.signIn(provider, options)),
    requestEmailLink: (email, options) =>
      requireOnline(() => inner.requestEmailLink(email, options)),
    signInWithEmailLink: (link) =>
      requireOnline(() => inner.signInWithEmailLink(link)),
    signOut: () => inner.signOut(),
    signOutEverywhere: () => requireOnline(() => inner.signOutEverywhere()),
    listIdentities: () => requireOnline(() => inner.listIdentities()),
    prepareLink: () => requireOnline(() => inner.prepareLink()),
    linkProvider: (provider) =>
      requireOnline(() => inner.linkProvider(provider)),
    unlinkProvider: (provider) =>
      requireOnline(() => inner.unlinkProvider(provider)),
    createSeparateAccount: (token) =>
      requireOnline(() => inner.createSeparateAccount(token)),
    getFreshToken: (options) => {
      if (offline.isOffline() && options?.skipCache === true) {
        return Promise.reject(offlineNetworkError());
      }
      return inner.getFreshToken(options);
    },
    ...(inner.completeHostedAuthRedirect === undefined
      ? {}
      : {
          completeHostedAuthRedirect: async (href) => {
            if (offline.isOffline()) throw offlineNetworkError();
            if (!canConnect())
              await waitUntilConnectable().catch(() => undefined);
            return await present(
              inner.completeHostedAuthRedirect,
              'inner.completeHostedAuthRedirect'
            )(href);
          },
        }),
  };
  sharePendingSignupUsername(client, inner);
  return client;
}
