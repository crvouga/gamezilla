import {
  type UserWritten,
  writtenText,
} from '@libs/moderation-shared-ts/user-written';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

export type SpaceHostUsername = {
  readonly username: Accessor<UserWritten<'username'> | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useSpaceHostUsername(
  spaceId: string | Accessor<string>
): SpaceHostUsername {
  const resolveId = (): string =>
    typeof spaceId === 'string' ? spaceId : spaceId();
  const enabled = createMemo(() => resolveId().length > 0);
  const query = createQuery(
    () =>
      sql<{ readonly username: UserWritten<'username'> | null }>`
      SELECT p.username
      FROM spaces AS s
      INNER JOIN profile AS p
        ON p.id = COALESCE(s.host_account_id, s.host_member_id)
      WHERE s.id = ${resolveId()}
      LIMIT 1
    `
  );
  const username = createMemo(() => {
    if (!enabled() || query.isLoading()) return null;
    const name = query.rows()[0]?.username ?? null;
    return writtenText('username', name);
  });
  return {
    username,
    isLoading: createMemo(() => enabled() && query.isLoading()),
  };
}
