import type { createAuthServerAdapter } from '@pkgs/auth-inhouse-server-ts/create-auth-server-adapter';
import type { EmailInboxEmulator } from '@pkgs/auth-inhouse-server-ts/email-inbox-emulator';
import type { BearerTokenStore } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { AuthModel } from './model';
import type { AuthIdps } from './providers';

export type AuthFabric = 'mockingbird-sqlite' | 'mockingbird-postgres';

export const AUTH_FABRICS: readonly AuthFabric[] = [
  'mockingbird-sqlite',
  'mockingbird-postgres',
];

export type ProviderAnswers = {
  readonly email: string;
  readonly consent: 'allow' | 'deny';
  readonly emailChoice: 'share' | 'hide';
};

export type ActorOutcome =
  | { readonly kind: 'ok' }
  | { readonly kind: 'error'; readonly code: string }
  | { readonly kind: 'link_required'; readonly token: string }
  | { readonly kind: 'failed'; readonly message: string };

export type ActorState = {
  readonly id: string;
  readonly port: AuthClientPort;
  readonly bearerStore: BearerTokenStore;
  online: boolean;
  answers: ProviderAnswers;
  pendingLink: {
    readonly token: string;
    readonly providers: readonly OauthProviderId[];
    readonly emails: readonly string[];
  } | null;
  last: ActorOutcome | null;
  offered: readonly SignInMethodId[] | null;
  ticket: { readonly bearer: string; readonly expiresAtMs: number } | null;
  bearer: string | null;
};

export type AuthStore = {
  readonly fabric: AuthFabric;
  readonly sql: SqlClient;
  readonly inbox: EmailInboxEmulator;
  readonly mail: { available: boolean };
  readonly server: ReturnType<typeof createAuthServerAdapter>;
  readonly idps: AuthIdps;
  readonly appleClientId: string;
  readonly fetch: (path: string, init?: RequestInit) => Promise<Response>;
  readonly wire: (url: string, init?: RequestInit) => Promise<Response>;
};

export type AuthSurface = {
  readonly session: Session;
  readonly store: AuthStore;
  readonly clients: ReadonlyMap<string, ActorState>;
  readonly model: AuthModel;
  readonly violations: string[];
  readonly outcomes: Record<string, number>;
  readonly directory: Record<OauthProviderId, readonly string[]>;
  fingerprint: string | null;
  lastStatus: number | null;
};

export function requireStore(store: AuthStore | undefined): AuthStore {
  if (store === undefined) {
    throw new Error('auth system: store is not booted');
  }
  return store;
}

export function requireActor(
  actors: ReadonlyMap<string, ActorState>,
  id: string
): ActorState {
  const actor = actors.get(id);
  if (actor === undefined) {
    throw new Error(`auth system: no actor ${id}`);
  }
  return actor;
}
