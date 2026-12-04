import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { ProfileEditScreenView } from './profile-edit-screen-view';
import { useOwnProfile } from './use-own-profile';

/** `/profile/edit`: routes each `ProfileEditScreenView` row to its editor. */
export function ProfileEditScreen(): JSX.Element {
  const router = useRouter();
  const profile = useOwnProfile();
  const engine = useSyncEngine();
  return (
    <ProfileEditScreenView
      status={profile.status()}
      identity={profile.identity()}
      onRetry={() => void engine.refreshQueries()}
      onOpenDetails={() => router.push('/profile/details')}
      onOpenSocialPrivacy={() => router.push('/profile/social-privacy')}
      onOpenPrivacy={() => router.push('/profile/privacy')}
      onOpenUsername={() => router.push('/profile/handle')}
      onOpenAvatar={() => router.push('/profile/avatar')}
    />
  );
}
