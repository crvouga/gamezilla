import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

type SpaceIdRow = { readonly id: string };

export function useLiveSpaceIds(): {
  readonly spaceIds: Accessor<readonly string[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const query = createQuery(
    () =>
      sql<SpaceIdRow>`
        SELECT id
        FROM spaces
        WHERE (stopped_at IS NULL AND ended_at IS NULL)
          AND deleted_at IS NULL
        ORDER BY created_at DESC
      `
  );
  const spaceIds = createMemo(() => query.rows().map((r) => r.id));
  return {
    spaceIds,
    isLoading: query.isLoading,
  };
}
