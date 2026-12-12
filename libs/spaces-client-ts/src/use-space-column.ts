import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

export const SpaceField = {
  hostId: 'host_id',
  createdAt: 'created_at',
  stoppedAt: 'stopped_at',
  visibility: 'visibility',
  hostAccountId: 'host_account_id',
  hostMemberId: 'host_member_id',
} as const;

export type SpaceFieldKey = keyof typeof SpaceField;

export type SpaceFieldColumn = (typeof SpaceField)[SpaceFieldKey];

type SpaceColumnRow = {
  readonly id: string;
  readonly title: UserWritten<'spaceTitle'> | null;
  readonly host_id: string | null;
  readonly created_at: string | null;
  readonly stopped_at: string | null;
  readonly visibility: string | null;
  readonly host_account_id: string | null;
  readonly host_member_id: string | null;
};

function spaceRowByIdSql(spaceId: string): Sql<SpaceColumnRow> {
  return sql<SpaceColumnRow>`
    SELECT id, title, host_id, created_at,
           COALESCE(stopped_at, ended_at) AS stopped_at, visibility, host_account_id, host_member_id
    FROM spaces
    WHERE id = ${spaceId}
  `;
}

export type SpaceColumn = {
  readonly value: Accessor<string | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useSpaceColumn(
  spaceId: string | Accessor<string>,
  field: SpaceFieldColumn
): SpaceColumn {
  const resolveId = (): string =>
    typeof spaceId === 'string' ? spaceId : spaceId();
  const query = createQuery(() => spaceRowByIdSql(resolveId()));
  const row = createMemo(() => query.rows()[0] ?? null);
  const value = createMemo(() => {
    const current = row();
    if (current === null) return null;
    const column = current[field];
    return typeof column === 'string' ? column : null;
  });
  return { value, isLoading: query.isLoading };
}

export type SpaceTitleColumn = {
  readonly value: Accessor<UserWritten<'spaceTitle'> | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useSpaceTitle(
  spaceId: string | Accessor<string>
): SpaceTitleColumn {
  const resolveId = (): string =>
    typeof spaceId === 'string' ? spaceId : spaceId();
  const query = createQuery(() => spaceRowByIdSql(resolveId()));
  const value = createMemo(() => query.rows()[0]?.title ?? null);
  return { value, isLoading: query.isLoading };
}
