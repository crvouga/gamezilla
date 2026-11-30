import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { createMemo } from 'solid-js';
import type {
  ProfileIdentity,
  ProfileScreenStatus,
} from './profile-screen-view';
import { useMyProfileId } from './public-use-my-profile-id';
import { useProfileRow } from './public-use-profile-row';
import { useFirstSyncError } from './use-first-sync-error';
import { useStandInName } from './use-stand-in-name';

/** The identity a person can see on their profile and while choosing what to edit. */
export function useOwnProfile() {
  const engine = useSyncEngine();
  const profileId = useMyProfileId();
  const profile = useProfileRow(profileId);
  const firstSyncError = useFirstSyncError();
  const row = createMemo(() => {
    const current = profile.row();
    return engine.paintReady() && current?.id === profileId() ? current : null;
  });
  const standInName = useStandInName(row);
  const status = createMemo((): ProfileScreenStatus => {
    if (!engine.paintReady() || (profile.isLoading() && row() === null))
      return 'loading';
    return row() === null && firstSyncError() ? 'failed' : 'ready';
  });
  const identity = createMemo((): ProfileIdentity | null => {
    const id = profileId();
    if (!engine.paintReady() || id === null) return null;
    const current = row();
    return {
      profileId: id,
      username: current?.username ?? null,
      avatarConfig: parseAvatarConfig(current?.avatar_config ?? null),
      isBot: current?.account_kind === 'synthetic',
      joinedAt: current?.created_at ?? null,
    };
  });
  return { status, identity, standInName };
}
