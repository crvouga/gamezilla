import type { AuthIdentity } from './auth-identity';
import type { AuthSessionStore } from './auth-session-state';
import type {
  OpenAuthSession,
  OpenAuthSessionResult,
} from './open-auth-session';
import type { OauthProviderId, SignInMethodId } from './sign-in-method';

export type { OpenAuthSession, OpenAuthSessionResult };

export type GetFreshTokenOptions = {
  readonly skipCache?: boolean;
};

export type SignInOptions = {
  readonly pendingLink?: string;
};

export interface AuthClientPort {
  readonly provider: string;
  readonly session: AuthSessionStore;
  signIn(provider: OauthProviderId, options?: SignInOptions): Promise<void>;
  requestEmailLink(email: string, options?: SignInOptions): Promise<void>;
  signInWithEmailLink(link: string): Promise<void>;
  signOut(): Promise<void>;
  signOutEverywhere(): Promise<void>;
  listIdentities(): Promise<readonly AuthIdentity[]>;
  prepareLink(): Promise<void>;
  linkProvider(provider: OauthProviderId): Promise<void>;
  unlinkProvider(provider: SignInMethodId): Promise<readonly AuthIdentity[]>;
  createSeparateAccount(pendingLinkToken: string): Promise<void>;
  getFreshToken(options?: GetFreshTokenOptions): Promise<string | null>;
  completeHostedAuthRedirect?(href?: string): Promise<void>;
}
