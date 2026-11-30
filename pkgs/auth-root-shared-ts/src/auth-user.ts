import type { AuthIdentity } from './auth-identity';

export type AuthUser = {
  readonly externalUserId: string;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly identities: readonly AuthIdentity[];
};
