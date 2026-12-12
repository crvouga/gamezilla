import {
  type UserWritten,
  writtenText,
} from '@libs/moderation-shared-ts/user-written';
import { profileRowByIdSql } from '@libs/profile-shared-ts/profile-row-sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

export const ProfileField = {
  avatarConfig: 'avatar_config',
  createdAt: 'created_at',
  accountKind: 'account_kind',
} as const satisfies Record<string, string>;

export type ProfileFieldKey = keyof typeof ProfileField;

export type ProfileColumn = {
  readonly value: Accessor<string | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useProfileColumn(
  profileId: Accessor<string>,
  field: ProfileFieldKey
): ProfileColumn {
  const column = ProfileField[field];
  const { rows, isLoading } = createQuery(() => profileRowByIdSql(profileId()));
  const value = createMemo(() => {
    const row = rows()[0] ?? null;
    if (row === null) return null;
    const cell = row[column];
    if (typeof cell !== 'string') return null;
    return cell;
  });
  return { value, isLoading };
}

export type ProfileUsername = {
  readonly value: Accessor<UserWritten<'username'> | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useProfileUsername(
  profileId: Accessor<string>
): ProfileUsername {
  const { rows, isLoading } = createQuery(() => profileRowByIdSql(profileId()));
  const value = createMemo(() =>
    writtenText('username', rows()[0]?.username ?? null)
  );
  return { value, isLoading };
}
