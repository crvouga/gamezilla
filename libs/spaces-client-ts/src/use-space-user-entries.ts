import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameText } from '@libs/moderation-shared-ts/display';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

export type SpaceUserEntry = {
  readonly userId: string;
  readonly username: string;
  readonly avatarConfig: string | null;
};

type SpaceUserRow = {
  readonly user_id: string;
  readonly username: UserWritten<'username'> | null;
  readonly avatar_config: string | null;
};

export function useSpaceUserEntries(spaceId: Accessor<string>): {
  readonly entries: Accessor<readonly SpaceUserEntry[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const moderation = useModeration();
  const query = createQuery(
    () => sql<SpaceUserRow>`
      SELECT a.user_id, p.username, p.avatar_config
      FROM spaces_users AS a
      INNER JOIN profile AS p ON p.id = a.user_id
      WHERE a.space_id = ${spaceId()} AND a.deleted_at IS NULL
      ORDER BY p.username COLLATE NOCASE ASC
    `
  );
  const entries = createMemo(() =>
    query.rows().map((row) => ({
      userId: row.user_id,
      username: usernameText(moderation(), row.username, row.user_id),
      avatarConfig: row.avatar_config,
    }))
  );
  return { entries, isLoading: query.isLoading };
}
