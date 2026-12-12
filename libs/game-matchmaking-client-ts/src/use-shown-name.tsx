import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameText } from '@libs/moderation-shared-ts/display';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import { t } from '@lingui/core/macro';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';

export function useShownName(profileId: () => string): () => string {
  const moderation = useModeration();
  const { rows, isLoading } = createQuery(
    () => sql<{
      username: UserWritten<'username'> | null;
      deleted_at: string | null;
    }>`
      SELECT CASE WHEN deleted_at IS NULL THEN username END AS username, deleted_at
      FROM profile WHERE id = ${profileId()}`
  );
  return () => {
    if (isLoading()) return '';
    const profile = rows()[0];
    if (profile?.deleted_at) return t`Deleted account`;
    return (
      usernameText(moderation(), profile?.username, profileId()) || t`Player`
    );
  };
}
