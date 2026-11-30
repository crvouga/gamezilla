import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { AvatarRefusedChangeNotice } from './avatar-refused-change-notice';
import { useProfileScreenSlots } from './profile-screen-slots';
import { ProfileScreenView } from './profile-screen-view';
import { useOwnProfile } from './use-own-profile';
import { useUsernameChange } from './use-username-change';

/**
 * `/profile`: wires `ProfileScreenView` to the person's own profile row.
 * While the sync engine's paint gate is closed (sticky on a prior identity)
 * nothing is read, so the wrong person's name and face never flash.
 */
export function ProfileScreen(): JSX.Element {
  const slots = useProfileScreenSlots();
  const router = useRouter();
  const engine = useSyncEngine();
  const { status, identity, standInName } = useOwnProfile();
  const usernameChange = useUsernameChange();
  return (
    <ProfileScreenView
      status={status()}
      identity={identity()}
      standInName={standInName()}
      usernameChange={usernameChange()}
      notice={<AvatarRefusedChangeNotice />}
      friendsStats={slots.stats?.()}
      friendsActions={slots.actions?.()}
      friendsCount={slots.count?.()}
      friendsPlaying={slots.playing?.()}
      matchActivity={slots.matchActivity?.()}
      leaderboard={slots.leaderboard?.()}
      onBrowseSpaces={() => router.push('/')}
      onChangeAvatar={() => router.push('/profile/avatar')}
      onEditProfile={() => router.push('/profile/edit')}
      onOpenSettings={() => router.push('/more')}
      onChooseUsername={() => router.push('/profile/handle')}
      onRetry={() => void engine.refreshQueries()}
    />
  );
}
