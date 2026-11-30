import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { AvatarRefusedChangeNotice } from './avatar-refused-change-notice';
import { ProfileScreenView } from './profile-screen-view';
import { useOwnProfile } from './use-own-profile';
import { useUsernameChange } from './use-username-change';

export type ProfileScreenProps = {
  /** The friends panel's row to the friends list (guests open sign-in on tap). */
  readonly friendsStats?: JSX.Element | undefined;
  /** Second action pill beside Edit profile (e.g. Find friends). */
  readonly friendsActions?: JSX.Element | undefined;
  /** How many friends, for the identity's Friends fact. */
  readonly friendsCount?: JSX.Element | undefined;
  /** The rooms friends are playing in now: the main section (beside the rail on a desktop). */
  readonly friendsPlaying?: JSX.Element | undefined;
};

/**
 * `/profile`: wires `ProfileScreenView` to the person's own profile row.
 * While the sync engine's paint gate is closed (sticky on a prior identity)
 * nothing is read, so the wrong person's name and face never flash.
 */
export function ProfileScreen(props: ProfileScreenProps): JSX.Element {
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
      friendsStats={props.friendsStats}
      friendsActions={props.friendsActions}
      friendsCount={props.friendsCount}
      friendsPlaying={props.friendsPlaying}
      onEditProfile={() => router.push('/profile/edit')}
      onOpenSettings={() => router.push('/more')}
      onChooseUsername={() => router.push('/profile/handle')}
      onRetry={() => void engine.refreshQueries()}
    />
  );
}
