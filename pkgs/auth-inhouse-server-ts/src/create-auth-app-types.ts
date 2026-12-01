import type { AuthProviderEnv } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { EmailLinkDelivery } from './email-link-delivery';
import type { OauthProviders, OauthProvidersConfig } from './registry';
import type { SyntheticMonitorConfig } from './synthetic-monitor';

export type CreateAuthAppProviders = OauthProvidersConfig;

export type CreateAuthAppDeps = {
  readonly getSql: () => SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly http: HttpClient;
  readonly secret: string;
  readonly sessionLifetimeMs?: number;
  readonly baseURL: string;
  readonly publicPathPrefix?: string;
  readonly trustedOrigins: readonly string[];
  readonly providers: CreateAuthAppProviders;
  readonly callbackOrigin?: string;
  readonly syntheticMonitor?: SyntheticMonitorConfig;
  readonly emailLinks?: EmailLinkDelivery;
  readonly onUserChanged?: (userId: string) => Promise<void>;
  readonly onProviderTokenReleased?: AuthProviderEnv['onProviderTokenReleased'];
};

export type AuthAppCtx = {
  readonly deps: CreateAuthAppDeps;
  readonly oauth: OauthProviders;
};
