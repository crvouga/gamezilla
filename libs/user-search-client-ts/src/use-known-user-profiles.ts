import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { displayUsername } from '@libs/moderation-shared-ts/display';
import {
  storedText,
  type UserWritten,
} from '@libs/moderation-shared-ts/user-written';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

export function useKnownUserProfiles(query: Accessor<string>): {
  readonly profiles: Accessor<readonly UserSearchResult[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const myId = useMyId();
  const moderation = useModeration();
  const known = createQuery(
    () => sql<{
      readonly id: string;
      readonly username: UserWritten<'username'>;
      readonly avatar_config: string | null;
    }>`
    SELECT p.id, p.username, p.avatar_config FROM profile AS p
    WHERE p.id <> ${myId()} AND p.deleted_at IS NULL
      AND p.username_norm <> ''
      AND NOT EXISTS (
        SELECT 1 FROM friends_blocks AS b
        WHERE b.deleted_at IS NULL AND b.blocker_id = p.id AND b.blocked_id = ${myId()}
      )
    ORDER BY p.username_norm ASC
  `
  );
  const profiles = createMemo(() =>
    known
      .rows()
      .filter((row) =>
        storedText(row.username)
          .toLowerCase()
          .startsWith(query().trim().toLowerCase())
      )
      .filter(
        (row) => !displayUsername(moderation(), row.username, row.id).masked
      )
      .map((row) => ({
        userId: row.id,
        username: row.username,
        avatarConfig: row.avatar_config,
      }))
  );
  return { profiles, isLoading: known.isLoading };
}
