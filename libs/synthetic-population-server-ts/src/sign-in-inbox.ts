import { isSyntheticAddress } from '@libs/synthetic-population-shared-ts/synthetic-address';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { Lease, SyntheticPopulationPorts } from './records';
import { isoAt } from './records';

export type SignInMail = {
  readonly email: string;
  readonly link: string;
  readonly expiresAt: number;
};

export type SignInInboxPorts = Pick<
  SyntheticPopulationPorts,
  'clock' | 'createId'
>;

export type TakenSignInLink =
  | { readonly owned: false }
  | { readonly owned: true; readonly link: string | null };

export class SignInInbox {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: SignInInboxPorts
  ) {}

  async deliver(mail: SignInMail): Promise<void> {
    const email = mail.email.trim().toLowerCase();
    if (!isSyntheticAddress(email)) return;
    const now = isoAt(this.ports.clock.now());
    await this.db.transaction(async (tx) => {
      const leased = await tx.query(
        sql<{
          id: string;
        }>`SELECT id FROM population_users WHERE email = ${email} AND worker_id IS NOT NULL AND lease_until > ${now} AND deleted_at IS NULL`
      );
      if (leased.length === 0) return;
      await tx.run(
        sql`UPDATE population_sign_in_mail SET link = ${null}, deleted_at = ${now}, updated_at = ${now} WHERE email = ${email} AND deleted_at IS NULL`
      );
      await tx.run(
        sql`INSERT INTO population_sign_in_mail (id, created_at, updated_at, email, link, expires_at) VALUES (${this.ports.createId()}, ${now}, ${now}, ${email}, ${mail.link}, ${isoAt(mail.expiresAt)})`
      );
    });
  }

  async take(lease: Omit<Lease, 'expiresAt'>): Promise<TakenSignInLink> {
    const now = isoAt(this.ports.clock.now());
    return this.db.transaction(async (tx) => {
      const owners = await tx.query(
        sql<{
          email: string;
        }>`SELECT email FROM population_users WHERE id = ${lease.userId} AND worker_id = ${lease.workerId} AND generation = ${lease.generation} AND lease_until > ${now} AND deleted_at IS NULL`
      );
      const owner = owners[0];
      if (owner === undefined) return { owned: false };
      const newest = await tx.query(
        sql<{
          id: string;
          link: string | null;
        }>`SELECT id, link FROM population_sign_in_mail WHERE email = ${owner.email} AND expires_at > ${now} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1`
      );
      const erased = await tx.query(
        sql<{
          id: string;
        }>`UPDATE population_sign_in_mail SET link = ${null}, deleted_at = ${now}, updated_at = ${now} WHERE email = ${owner.email} AND deleted_at IS NULL RETURNING id`
      );
      const mail = newest[0];
      const claimed =
        mail !== undefined && erased.some((row) => row.id === mail.id);
      return { owned: true, link: claimed ? mail.link : null };
    });
  }
}

export function syntheticPopulationSignInMail(deps: {
  readonly getDb: () => SqlClient;
  readonly ports: SignInInboxPorts;
}) {
  return {
    accepts: (email: string): boolean => isSyntheticAddress(email),
    deliver: (mail: SignInMail): Promise<void> =>
      new SignInInbox(deps.getDb(), deps.ports).deliver(mail),
  };
}
