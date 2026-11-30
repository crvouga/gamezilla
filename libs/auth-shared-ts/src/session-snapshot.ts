import type { AuthSessionState } from '@pkgs/auth-root-shared-ts/auth-session-state';

export function isAuthSessionSignedIn(state: AuthSessionState): boolean {
  return state.isHydrated && state.error === null && state.session !== null;
}

export function authSessionError(state: AuthSessionState): Error | null {
  return state.error;
}
