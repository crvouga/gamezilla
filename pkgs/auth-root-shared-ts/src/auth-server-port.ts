import type { AuthUser } from './auth-user';
import type { VerifiedSession } from './verified-session';

export interface AuthServerPort {
  readonly provider: string;
  verifySessionToken(token: string): Promise<VerifiedSession | null>;
  getUser(externalUserId: string): Promise<AuthUser | null>;
  deleteUser(externalUserId: string): Promise<void>;
  isSyntheticMonitorCredential?(presented: string): Promise<boolean>;
}
