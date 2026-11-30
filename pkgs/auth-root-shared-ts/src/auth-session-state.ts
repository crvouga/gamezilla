import type { VerifiedSession } from './verified-session';

export type AuthSessionState = {
  readonly session: VerifiedSession | null;
  readonly isHydrated: boolean;
  readonly error: Error | null;
};

export type AuthSessionStore = {
  readonly getSnapshot: () => AuthSessionState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly refresh: () => Promise<void>;
};

export const AUTH_SESSION_INITIAL: AuthSessionState = {
  session: null,
  isHydrated: false,
  error: null,
};
