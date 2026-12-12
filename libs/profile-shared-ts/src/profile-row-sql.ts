import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type ProfileRow = {
  readonly id: string;
  readonly created_at: string | null;
  readonly username: UserWritten<'username'> | null;
  readonly username_changed_at: string | null;
  readonly avatar_config: string | null;
  readonly account_kind: string | null;
};

export function profileRowByIdSql(profileId: string): Sql<ProfileRow> {
  return sql<ProfileRow>`
    SELECT id, created_at, username, username_changed_at, avatar_config, account_kind
    FROM profile
    WHERE id = ${profileId} AND deleted_at IS NULL
  `;
}
