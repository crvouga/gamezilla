import { IDP_PROVIDER_LABEL } from '@pkgs/auth-inhouse-shared-ts/provider-label';
import {
  idpAccounts,
  idpEmailLinks,
  idpLinkTickets,
  idpOauthStates,
  idpPendingLinks,
  idpSessions,
  idpUsers,
} from '@pkgs/auth-inhouse-shared-ts/tables';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { AuthUser } from '@pkgs/auth-root-shared-ts/auth-user';
import type { VerifiedSession } from '@pkgs/auth-root-shared-ts/verified-session';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { identityJson } from './identity-handlers';
import { IdentityRepository } from './identity-repository';
import { IdpRepository } from './idp-repository';
import {
  isSyntheticMonitor,
  monitorTokenMatches,
  type SyntheticMonitorConfig,
} from './synthetic-monitor';

const ERASED_WITH_AN_ACCOUNT = [
  idpEmailLinks,
  idpSessions,
  idpAccounts,
  idpLinkTickets,
  idpPendingLinks,
  idpOauthStates,
  idpUsers,
].map((table) => table.name);

export type CreateAuthServerAdapterDeps = {
  readonly getSql: () => SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly secret: string;
  readonly syntheticMonitor?: SyntheticMonitorConfig;
};

function repository(
  deps: CreateAuthServerAdapterDeps,
  tx: SqlTx = deps.getSql()
): IdpRepository {
  return new IdpRepository(tx, deps.clock, deps.createId, deps.secret);
}

async function verifySessionToken(
  deps: CreateAuthServerAdapterDeps,
  token: string
): Promise<VerifiedSession | null> {
  if (token.length === 0) return null;
  const found = await repository(deps).findSessionByToken(token);
  if (found === null) return null;
  return {
    synthetic: isSyntheticMonitor(found.user.id),
    externalUserId: found.user.id,
    accountId: null,
    email: found.user.email,
    expiresAt: new Date(found.session.expires_at),
    authenticatedAt: new Date(found.session.created_at),
  };
}

async function getUser(
  deps: CreateAuthServerAdapterDeps,
  externalUserId: string,
  tx: SqlTx = deps.getSql()
): Promise<AuthUser | null> {
  const user = await repository(deps, tx).findUserById(externalUserId);
  if (user === null) return null;
  const identities = await new IdentityRepository(
    tx,
    deps.clock,
    deps.createId
  ).listForUser(externalUserId);
  return {
    externalUserId: user.id,
    email: user.email,
    displayName: user.name,
    avatarUrl: user.image,
    identities: identities.map(identityJson),
  };
}

export function createAuthServerAdapter(
  deps: CreateAuthServerAdapterDeps
): AuthServerPort {
  return {
    provider: IDP_PROVIDER_LABEL,
    erasableTables: ERASED_WITH_AN_ACCOUNT,
    verifySessionToken: (token) => verifySessionToken(deps, token),
    getUser: (externalUserId, tx) => getUser(deps, externalUserId, tx),
    ...(deps.syntheticMonitor === undefined
      ? {}
      : {
          isSyntheticMonitorCredential: (presented: string) =>
            Promise.resolve(
              monitorTokenMatches(deps.secret, deps.syntheticMonitor, presented)
            ),
        }),
    deleteUser: async (externalUserId, tx) => {
      await tx.run(sql`
        DELETE FROM idp_email_links WHERE email IN (
          SELECT provider_user_id FROM idp_accounts
          WHERE user_id = ${externalUserId} AND provider = ${'email'}
        )
      `);
      await tx.run(
        sql`DELETE FROM idp_sessions WHERE user_id = ${externalUserId}`
      );
      await tx.run(
        sql`DELETE FROM idp_accounts WHERE user_id = ${externalUserId}`
      );
      await tx.run(
        sql`DELETE FROM idp_link_tickets WHERE user_id = ${externalUserId}`
      );
      await tx.run(
        sql`DELETE FROM idp_pending_links WHERE target_user_id = ${externalUserId}`
      );
      await tx.run(
        sql`DELETE FROM idp_oauth_states WHERE user_id = ${externalUserId} OR link_user_id = ${externalUserId}`
      );
      await tx.run(sql`DELETE FROM idp_users WHERE id = ${externalUserId}`);
    },
  };
}
