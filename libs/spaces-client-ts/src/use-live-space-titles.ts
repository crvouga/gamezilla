import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { spaceTitleText } from '@libs/moderation-shared-ts/display';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

type LiveTitleRow = {
  readonly id: string;
  readonly title: UserWritten<'spaceTitle'> | null;
};

export type LiveSpaceTitles = {
  readonly titles: Accessor<ReadonlyMap<string, string>>;
  readonly isLoading: Accessor<boolean>;
};

export function useLiveSpaceTitles(): LiveSpaceTitles {
  const moderation = useModeration();
  const query = createQuery(
    () => sql<LiveTitleRow>`
      SELECT id, title
      FROM spaces
      WHERE (stopped_at IS NULL AND ended_at IS NULL) AND deleted_at IS NULL
    `
  );
  const titles = createMemo(() => {
    const byId = new Map<string, string>();
    for (const row of query.rows()) {
      const title = spaceTitleText(moderation(), row.title, row.id);
      if (title !== null && title.length > 0) byId.set(row.id, title);
    }
    return byId;
  });
  return { titles, isLoading: query.isLoading };
}
