import type { AppAuthContext } from './auth-context';

export type AuthContext = AppAuthContext & {
  readonly __authenticatedAccount: true;
};

export type SignInTriggerResult = 'completed' | 'redirecting';
