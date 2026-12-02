import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import {
  AUTH_SESSION_INITIAL,
  type AuthSessionStore,
} from '@pkgs/auth-root-shared-ts/auth-session-state';

export function inertAuthSession(): AuthSessionStore {
  return {
    getSnapshot: () => AUTH_SESSION_INITIAL,
    subscribe: () => () => undefined,
    refresh: async () => undefined,
  };
}

/** A complete auth port whose every member does nothing; a test overrides what it exercises. */
export function authClientPortDouble(
  overrides: Partial<AuthClientPort> = {}
): AuthClientPort {
  return {
    provider: 'test-port',
    session: inertAuthSession(),
    signIn: async () => undefined,
    requestEmailLink: async () => undefined,
    signInWithEmailLink: async () => undefined,
    signOut: async () => undefined,
    signOutEverywhere: async () => undefined,
    listIdentities: async () => [],
    prepareLink: async () => undefined,
    linkProvider: async () => undefined,
    unlinkProvider: async () => [],
    createSeparateAccount: async () => undefined,
    getFreshToken: async () => null,
    ...overrides,
  };
}
