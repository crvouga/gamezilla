import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import {
  hostSyntheticUser,
  requestEmailLink,
  signInWithEmailLink,
} from '@libs/harness-ts/email-link-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { signedInAccountOf } from '@libs/harness-ts/identity';
import type { Lease } from '@libs/synthetic-population-server-ts/records';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { fixtureWorkerRpc } from './fixture-worker-rpc';

export type SyntheticUserSignIn = {
  readonly lease: Lease;
  readonly email: string;
};

export function syntheticUserActor(name: string): string {
  return name.toLowerCase();
}

export async function syntheticUserSignIn(
  s: ProductHarness,
  name: string
): Promise<SyntheticUserSignIn> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    id: string;
    email: string;
    worker_id: string | null;
    generation: number;
    lease_until: string | Date | null;
  }>`
    SELECT id, email, worker_id, generation, lease_until FROM population_users
    WHERE username = ${name} AND deleted_at IS NULL`);
  const row = rows[0];
  if (row === undefined || row.worker_id === null || row.lease_until === null)
    throw new Error(`No worker is running the Synthetic User ${name}`);
  return {
    email: row.email,
    lease: {
      userId: row.id,
      workerId: row.worker_id,
      generation: Number(row.generation),
      expiresAt: new Date(row.lease_until).toISOString(),
    },
  };
}

export async function syntheticUserHasAddress(
  s: ProductHarness,
  email: string
): Promise<boolean> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{ id: string }>`
    SELECT id FROM population_users
    WHERE email = ${email.trim().toLowerCase()} AND deleted_at IS NULL`);
  return rows.length > 0;
}

export async function signInLinksWaitingFor(
  s: ProductHarness,
  email: string
): Promise<number> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{ id: string }>`
    SELECT id FROM population_sign_in_mail
    WHERE email = ${email.trim().toLowerCase()}
      AND link IS NOT NULL AND deleted_at IS NULL`);
  return rows.length;
}

export async function signInMailAddresses(
  s: ProductHarness
): Promise<readonly string[]> {
  const rows = await s.harness.serverSql.sqlClient.query(
    sql<{
      email: string;
    }>`SELECT DISTINCT email FROM population_sign_in_mail ORDER BY email`
  );
  return rows.map((row) => row.email);
}

function ownership(lease: Lease) {
  return {
    userId: lease.userId,
    workerId: lease.workerId,
    generation: lease.generation,
  };
}

export async function takeSyntheticUserSignInLink(
  s: ProductHarness,
  lease: Lease
): Promise<string | null> {
  const client = await fixtureWorkerRpc(s);
  const response = await client['take-sign-in-link'].$post({
    json: ownership(lease),
  });
  if (response.status !== 200) return null;
  return (await response.json()).link;
}

export const givenSyntheticUserDevice = scenarioAction({
  name: 'givenSyntheticUserDevice',
  act: async (s, actor: string) => {
    await Promise.resolve(hostSyntheticUser.act(s, actor));
    await actorUi(s, actor);
  },
});

export const requestSyntheticUserSignInLink = scenarioAction({
  name: 'requestSyntheticUserSignInLink',
  act: async (s, actor: string, email: string) => {
    await Promise.resolve(requestEmailLink.act(s, actor, email));
  },
});

export const signInSyntheticUser = scenarioAction({
  name: 'signInSyntheticUser',
  act: async (s, actor: string, user: SyntheticUserSignIn) => {
    await Promise.resolve(requestEmailLink.act(s, actor, user.email));
    const link = await takeSyntheticUserSignInLink(s, user.lease);
    if (link === null)
      throw new Error('No sign-in link reached the internal inbox');
    await Promise.resolve(signInWithEmailLink.act(s, actor, link));
    await pollUntil(
      s,
      async () => (await signedInAccountOf(s, actor)) ?? null,
      { maxMs: 20_000, description: "the Synthetic User's account is ready" }
    );
  },
});
