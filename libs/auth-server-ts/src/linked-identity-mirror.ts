import type { AuthIdentity } from '@pkgs/auth-root-shared-ts/auth-identity';
import { OAUTH_PROVIDER_IDS } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  managedInsertColumns,
  managedUpdatedAtIso,
} from '@pkgs/sync-engine-shared-ts/managed-columns';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

type MirrorRow = {
  readonly id: string;
  readonly user_id: string;
  readonly deleted_at: string | null;
};

function identityMetadata(identity: AuthIdentity): Record<string, unknown> {
  return {
    email: identity.email,
    emailVerified: identity.emailVerified,
    isPrivateEmail: identity.isPrivateEmail,
    emailForwarding: identity.emailForwarding,
    name: identity.name,
    linkedAt: identity.linkedAt,
    lastSignInAt: identity.lastSignInAt,
  };
}

export class LinkedIdentityMirror {
  constructor(
    private readonly tx: SqlTx,
    private readonly time: {
      readonly now: () => number;
      readonly createId: CreateId;
    }
  ) {}

  async mirror(
    userId: string,
    identities: readonly AuthIdentity[]
  ): Promise<void> {
    for (const provider of OAUTH_PROVIDER_IDS) {
      const identity = identities.find((row) => row.provider === provider);
      if (identity === undefined) await this.tombstone(userId, provider);
      else await this.upsert(userId, identity);
    }
  }

  private async rowFor(
    userId: string,
    provider: string
  ): Promise<MirrorRow | null> {
    const rows = await this.tx.query(sql<MirrorRow>`
      SELECT id, user_id, deleted_at FROM auth_external_accounts
      WHERE user_id = ${userId} AND provider = ${provider}
      LIMIT 1
    `);
    return rows[0] ?? null;
  }

  private async rowForIdentity(
    identity: AuthIdentity
  ): Promise<MirrorRow | null> {
    const rows = await this.tx.query(sql<MirrorRow>`
      SELECT id, user_id, deleted_at FROM auth_external_accounts
      WHERE provider = ${identity.provider}
        AND external_id = ${identity.providerUserId}
      LIMIT 1
    `);
    return rows[0] ?? null;
  }

  private async write(
    id: string,
    userId: string,
    identity: AuthIdentity
  ): Promise<void> {
    const nowIso = managedUpdatedAtIso(this.time.now);
    await this.tx.run(sql<void>`
      UPDATE auth_external_accounts
      SET user_id = ${userId},
          external_id = ${identity.providerUserId},
          metadata = ${JSON.stringify(identityMetadata(identity))},
          deleted_at = ${null},
          updated_at = ${nowIso}
      WHERE id = ${id}
    `);
  }

  private async retire(row: MirrorRow, identity: AuthIdentity): Promise<void> {
    const nowIso = managedUpdatedAtIso(this.time.now);
    const retired = `${identity.providerUserId}:retired:${this.time.createId()}`;
    await this.tx.run(sql<void>`
      UPDATE auth_external_accounts
      SET external_id = ${retired},
          deleted_at = COALESCE(deleted_at, ${nowIso}),
          updated_at = ${nowIso}
      WHERE id = ${row.id}
    `);
  }

  private async upsert(userId: string, identity: AuthIdentity): Promise<void> {
    const mine = await this.rowFor(userId, identity.provider);
    const elsewhere = await this.rowForIdentity(identity);
    if (mine !== null) {
      if (elsewhere !== null && elsewhere.id !== mine.id) {
        await this.retire(elsewhere, identity);
      }
      await this.write(mine.id, userId, identity);
      return;
    }
    if (elsewhere !== null) {
      await this.write(elsewhere.id, userId, identity);
      return;
    }
    const managed = managedInsertColumns(this.time.createId, this.time.now);
    await this.tx.run(sql<void>`
      INSERT INTO auth_external_accounts (
        id, created_at, updated_at, user_id, provider, external_id, metadata
      )
      VALUES (
        ${managed.id}, ${managed.created_at}, ${managed.updated_at}, ${userId},
        ${identity.provider}, ${identity.providerUserId},
        ${JSON.stringify(identityMetadata(identity))}
      )
    `);
  }

  private async tombstone(userId: string, provider: string): Promise<void> {
    const mine = await this.rowFor(userId, provider);
    if (mine === null || mine.deleted_at !== null) return;
    const nowIso = managedUpdatedAtIso(this.time.now);
    await this.tx.run(sql<void>`
      UPDATE auth_external_accounts
      SET deleted_at = ${nowIso}, updated_at = ${nowIso}
      WHERE id = ${mine.id}
    `);
  }
}
