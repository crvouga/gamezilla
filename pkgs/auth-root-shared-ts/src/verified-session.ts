export type VerifiedSession = {
  readonly synthetic?: boolean;
  readonly externalUserId: string;
  readonly accountId: string | null;
  readonly email: string | null;
  readonly expiresAt: Date | null;
  readonly authenticatedAt: Date | null;
};
