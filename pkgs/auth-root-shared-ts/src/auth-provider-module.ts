import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { AuthServerPort } from './auth-server-port';
import type { OauthProviderId, SignInMethodId } from './sign-in-method';

export type ReleasedProviderToken = {
  readonly provider: OauthProviderId;
  readonly refreshToken: string;
};

export type ProviderTokenRevocation = 'revoked' | 'rejected' | 'unavailable';

export type AfterUserChangeCommitted = () => Promise<void>;

export type AuthProviderEnv = {
  readonly readSecret: (name: string) => Promise<string | null>;
  readonly isProduction: boolean;
  readonly apiOrigin: string;
  readonly apiPathPrefix: string;
  readonly clientOrigins: readonly string[];
  readonly clientSchemes: readonly string[];
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly http: HttpClient;
  readonly getSql: () => SqlClient;
  readonly onUserChanged: (
    externalUserId: string,
    tx: SqlTx
  ) => Promise<AfterUserChangeCommitted>;
  readonly onProviderTokenReleased: (
    released: ReleasedProviderToken,
    tx: SqlTx
  ) => Promise<void>;
};

export type AuthProviderHandler = {
  readonly pathPrefix: string;
  fetch(request: Request): Promise<Response>;
};

export type AuthProvider = {
  readonly server: AuthServerPort;
  readonly signInMethods: readonly SignInMethodId[];
  readonly handler?: AuthProviderHandler;
  revokeProviderToken(
    released: ReleasedProviderToken
  ): Promise<ProviderTokenRevocation>;
};

export type AuthProviderModule = {
  readonly provider: string;
  create(env: AuthProviderEnv): Promise<AuthProvider>;
  reconcilePostgres?(args: {
    readonly sqlClient: SqlClient;
    readonly dbScope: PostgresDbScope;
  }): Promise<void>;
};

export class AuthProviderConfigError extends Error {
  constructor(provider: string, message: string) {
    super(`auth provider ${provider}: ${message}`);
    this.name = 'AuthProviderConfigError';
  }
}
