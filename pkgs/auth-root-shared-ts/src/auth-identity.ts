import type { SignInMethodId } from './sign-in-method';

export type AuthIdentity = {
  readonly provider: SignInMethodId;
  readonly providerUserId: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly isPrivateEmail: boolean;
  readonly emailForwarding: boolean;
  readonly name: string | null;
  readonly linkedAt: string;
  readonly lastSignInAt: string | null;
};
