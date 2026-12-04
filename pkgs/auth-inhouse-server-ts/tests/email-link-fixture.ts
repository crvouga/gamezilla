import { present } from '@pkgs/assert-root-shared-ts/present';
import { createAuthApp } from '@pkgs/auth-inhouse-server-ts/create-auth-app';
import type { CreateAuthAppDeps } from '@pkgs/auth-inhouse-server-ts/create-auth-app-types';
import type { EmailInboxEmulator } from '@pkgs/auth-inhouse-server-ts/email-inbox-emulator';
import { createEmailInboxEmulator } from '@pkgs/auth-inhouse-server-ts/email-inbox-emulator';
import type { EmailLinkDelivery } from '@pkgs/auth-inhouse-server-ts/email-link-delivery';
import { fieldOf } from '@pkgs/auth-inhouse-server-ts/json-record';
import type { ProviderIdentity } from '@pkgs/auth-inhouse-server-ts/provider-identity';
import { reconcileIdpPostgres } from '@pkgs/auth-inhouse-server-ts/reconcile-idp-postgres';
import { reconcileIdpSqlite } from '@pkgs/auth-inhouse-server-ts/reconcile-idp-sqlite';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import type { Hono } from 'hono';

export const SECRET = 'email-link-test-secret-0123456789abcdef';
export const APP_ORIGIN = 'https://app.example';
export const CALLBACK_URL = `${APP_ORIGIN}/sso-callback`;
export const UNSERVED_ADDRESS = 'carol@unserved.example';

export type Fabric = 'sqlite' | 'postgres';
export const FABRICS: Fabric[] = ['sqlite', 'postgres'];

export type SessionJson = {
  readonly token: string;
  readonly user: { readonly id: string; readonly email: string | null };
};

type FixtureOptions = {
  readonly fabric?: Fabric;
  readonly emailSignIn?: boolean;
  readonly mailDown?: boolean;
  readonly onProviderTokenReleased?: CreateAuthAppDeps['onProviderTokenReleased'];
};

type Post = (
  path: string,
  value: unknown,
  replica?: number,
  headers?: Record<string, string>
) => Promise<Response>;

type MailedToken = (
  email: string,
  extra?: Record<string, string>
) => Promise<string>;

export function googleIdentity(
  email: string,
  emailVerified: boolean
): ProviderIdentity {
  return {
    provider: 'google',
    providerUserId: `google-${email}`,
    email,
    emailVerified,
    isPrivateEmail: false,
    name: null,
    picture: null,
    accessToken: null,
    refreshToken: null,
  };
}

function isSessionJson(value: unknown): value is SessionJson {
  const user = fieldOf(value, 'user');
  const email = fieldOf(user, 'email');
  return (
    typeof fieldOf(value, 'token') === 'string' &&
    typeof fieldOf(user, 'id') === 'string' &&
    (email === null || typeof email === 'string')
  );
}

export async function sessionOf(res: Response): Promise<SessionJson> {
  const body: unknown = await res.json();
  if (!isSessionJson(body)) throw new Error('response is not a session');
  return body;
}

async function openDb(fabric: Fabric): Promise<SqlClient> {
  if (fabric === 'sqlite') {
    const db = SqlClientImplMockingbirdSqlite.open({ seed: 41 });
    await reconcileIdpSqlite(db);
    return db;
  }
  const db = SqlClientImplMockingbirdPostgres.open({ seed: 41 });
  await reconcileIdpPostgres(db);
  return db;
}

function emailLinkDeliveryFor(
  options: FixtureOptions,
  inbox: EmailInboxEmulator
): EmailLinkDelivery | undefined {
  if (options.emailSignIn === false) return undefined;
  if (options.mailDown !== true) return inbox.delivery;
  return {
    accepts: inbox.delivery.accepts,
    deliver: () => Promise.reject(new Error('Mail is down')),
  };
}

function authDepsFor(args: {
  readonly options: FixtureOptions;
  readonly db: SqlClient;
  readonly clock: CreateAuthAppDeps['clock'];
  readonly createId: CreateAuthAppDeps['createId'];
  readonly inbox: EmailInboxEmulator;
}): CreateAuthAppDeps {
  const { options, db, clock, createId, inbox } = args;
  const delivery = emailLinkDeliveryFor(options, inbox);
  return {
    getSql: () => db,
    clock,
    createId,
    secret: SECRET,
    baseURL: 'https://auth.example',
    trustedOrigins: [APP_ORIGIN],
    providers: {},
    http: { fetch: () => Promise.reject(new Error('Unexpected egress')) },
    ...(options.onProviderTokenReleased === undefined
      ? {}
      : { onProviderTokenReleased: options.onProviderTokenReleased }),
    ...(delivery === undefined ? {} : { emailLinks: delivery }),
  };
}

function postTo(apps: readonly Hono[]): Post {
  return (path, value, replica = 0, headers = {}) =>
    Promise.resolve(
      present(apps[replica], 'apps[replica]').request(
        `https://auth.example/auth/${path}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify(value),
        }
      )
    );
}

function mailedTokenFor(post: Post, inbox: EmailInboxEmulator): MailedToken {
  return async (email, extra = {}) => {
    const before = inbox.all().length;
    const res = await post('email/request', { email, ...extra });
    const mail = inbox.all()[before];
    if (res.status !== 202 || mail === undefined) {
      throw new Error(`No link was mailed to ${email} (${String(res.status)})`);
    }
    return mail.token;
  };
}

function signInFor(
  post: Post,
  mailedToken: MailedToken
): (email: string) => Promise<SessionJson> {
  return async (email) => {
    const res = await post('email/confirm', {
      token: await mailedToken(email),
    });
    if (res.status !== 200) {
      throw new Error(`${email} was not signed in (${String(res.status)})`);
    }
    return await sessionOf(res);
  };
}

export async function emailLinkFixture(options: FixtureOptions = {}) {
  const { clock } = createHarnessClock({ startMs: Date.UTC(2026, 0, 1) });
  const { createId } = createHarnessIds(41);
  const db = await openDb(options.fabric ?? 'sqlite');
  const inbox = createEmailInboxEmulator({
    accepts: (email) => !email.endsWith('@unserved.example'),
  });
  const deps = authDepsFor({ options, db, clock, createId, inbox });
  const post = postTo([createAuthApp(deps), createAuthApp(deps)]);
  const mailedToken = mailedTokenFor(post, inbox);
  return {
    db,
    clock,
    deps,
    inbox,
    post,
    mailedToken,
    signIn: signInFor(post, mailedToken),
  };
}
