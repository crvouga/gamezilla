import { accountMutationEnv } from '@libs/auth-shared-ts/account-mutation-env';
import {
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { HARNESS_AUTH_SECRET } from '@libs/sub-shared-ts/harness-constants';
import { hashAuthSecret } from '@pkgs/auth-inhouse-shared-ts/token-hash';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { ProductHarness } from './harness';
import { productExtra } from './harness';
import { harnessIdpEmail } from './idp';

export function actorEmail(s: ProductHarness, actorId: string): string {
  const http = productExtra(s).http;
  return http.kind === 'stack'
    ? harnessIdpEmail(`${actorId}.${http.accountTag}`)
    : harnessIdpEmail(actorId);
}

export type AppleAccountKind = 'gmail' | 'icloud';

export function actorAppleEmail(
  s: ProductHarness,
  actorId: string,
  kind: AppleAccountKind
): string {
  const gmail = actorEmail(s, actorId);
  if (kind === 'gmail') return gmail;
  return `${gmail.slice(0, gmail.indexOf('@'))}@icloud.com`;
}

export async function accountIdOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly user_id: string;
  }>`
    SELECT a.user_id
    FROM auth_external_accounts a
    JOIN idp_users u ON u.id = a.external_id
    WHERE a.provider = 'idp'
      AND u.email = ${actorEmail(s, actorId)}
      AND a.deleted_at IS NULL
    LIMIT 1`);
  return rows[0]?.user_id ?? null;
}

export function actorLocalSql(
  s: ProductHarness,
  actorId: string
): SqlTx | null {
  const actor = s.actors.get(actorId);
  if (actor !== undefined) return actor.localSql();
  return s.harness.clientSql(actorId)?.sqlClient ?? null;
}

export async function deviceMemberIdOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const actor = s.actors.get(actorId);
  if (actor !== undefined) return actor.memberId();
  const env = await s.harness.client(actorId);
  const id = env.secureStorage.getValue(LAST_LOCAL_ACCOUNT_ID_KEY);
  return typeof id === 'string' ? id : null;
}

export async function serverSignInMethodsOf(
  s: ProductHarness,
  accountId: string
): Promise<string[]> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly provider: string;
  }>`
    SELECT i.provider
    FROM idp_accounts i
    JOIN auth_external_accounts a ON a.external_id = i.user_id
    WHERE a.provider = 'idp'
      AND a.user_id = ${accountId}
      AND a.deleted_at IS NULL
    ORDER BY i.provider`);
  return rows.map((row) => row.provider);
}

export async function localSignInMethodsOf(
  s: ProductHarness,
  actorId: string,
  accountId?: string
): Promise<string[]> {
  const local = actorLocalSql(s, actorId);
  if (local === null) return [];
  const rows = await local.query(
    accountId === undefined
      ? sql<{ readonly provider: string }>`
    SELECT provider FROM auth_external_accounts
    WHERE provider IN ('google', 'apple') AND deleted_at IS NULL
    ORDER BY provider`
      : sql<{ readonly provider: string }>`
    SELECT provider FROM auth_external_accounts
    WHERE provider IN ('google', 'apple') AND deleted_at IS NULL
      AND user_id = ${accountId}
    ORDER BY provider`
  );
  return rows.map((row) => row.provider);
}

export async function localAccountIdOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const local = actorLocalSql(s, actorId);
  if (local === null) return null;
  const rows = await local.query(sql<{ readonly user_id: string }>`
    SELECT user_id FROM auth_external_accounts
    WHERE provider = 'idp' AND deleted_at IS NULL
    ORDER BY updated_at DESC
    LIMIT 1`);
  return rows[0]?.user_id ?? null;
}

export async function signedInAccountOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const env = await s.harness.client(actorId);
  const actor = s.actors.get(actorId);
  const token =
    actor === undefined
      ? env.secureStorage.getValue(SESSION_TOKEN_KEY)
      : await actor.sessionToken();
  if (typeof token !== 'string' || token.length === 0) return null;
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly user_id: string;
    readonly expires_at: unknown;
  }>`
    SELECT a.user_id, se.expires_at
    FROM idp_sessions se
    JOIN auth_external_accounts a ON a.external_id = se.user_id
    WHERE se.token_hash = ${hashAuthSecret(HARNESS_AUTH_SECRET, token)}
      AND a.provider = 'idp'
      AND a.deleted_at IS NULL
    LIMIT 1`);
  const row = rows[0];
  if (row === undefined) return null;
  const expires =
    row.expires_at instanceof Date
      ? row.expires_at.getTime()
      : Date.parse(String(row.expires_at));
  return expires > s.harness.clock.now() ? row.user_id : null;
}

export type PlayerIdentity = {
  readonly actorId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
};

export async function playerIdentityOf(
  s: ProductHarness,
  actorId: string
): Promise<PlayerIdentity | null> {
  const account = await signedInAccountOf(s, actorId);
  if (account !== null)
    return { actorId: account, accountId: account, isAnon: false };
  const guest = await deviceMemberIdOf(s, actorId);
  return guest === null
    ? null
    : { actorId: guest, accountId: null, isAnon: true };
}

export async function playerIdOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await playerIdentityOf(s, actorId))?.actorId ?? null;
}

export function accountPlayer(accountId: string): PlayerIdentity {
  return { actorId: accountId, accountId, isAnon: false };
}

export function playerMutationEnv(
  player: PlayerIdentity,
  ports: Parameters<typeof accountMutationEnv>[1]
): MutationEnv {
  return {
    ...accountMutationEnv(player.actorId, ports),
    accountId: player.accountId,
    isAnon: player.isAnon,
  };
}
