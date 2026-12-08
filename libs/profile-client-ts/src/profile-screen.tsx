import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
import { AvatarRefusedChangeNotice } from './avatar-refused-change-notice';
import { useProfileScreenSlots } from './profile-screen-slots';
import { ProfileScreenView } from './profile-screen-view';
import {
  type ProfileTabKey,
  SocialProfileTabsView,
} from './social-profile-tabs-view';
import { useOwnProfile } from './use-own-profile';
import { useUserProfileView } from './use-social-profile';
import { useUsernameChange } from './use-username-change';

function useProfileShare(userId: () => string) {
  const env = useOptionalClientEnv();
  const timers = useTimers();
  const [copied, setCopied] = createSignal(false);
  const share = () => {
    const id = userId();
    if (id.length === 0) return;
    const origin = env?.origin() ?? '';
    const url = `${origin}/profile/user/${id}`;
    void (env?.clipboard.writeText(url) ?? Promise.resolve()).then(() => {
      setCopied(true);
      timers.setTimeout(() => setCopied(false), 2000);
    });
  };
  return { copied, share };
}

/** `/profile`: wires `ProfileScreenView` to profile data and Instagram-style tabs. */
export function ProfileScreen(): JSX.Element {
  const slots = useProfileScreenSlots();
  const router = useRouter();
  const engine = useSyncEngine();
  const { status, identity, standInName } = useOwnProfile();
  const usernameChange = useUsernameChange();
  const [activeTab, setActiveTab] = createSignal<ProfileTabKey>('activity');
  const myId = () => identity()?.profileId ?? '';
  const { copied, share } = useProfileShare(myId);
  const socialEnabled = slots.socialEnabled === true;
  const viewQuery = socialEnabled ? useUserProfileView(myId) : null;
  const viewRegion = createMemo(() =>
    viewQuery !== null ? queryRegion(viewQuery(), (val) => val) : null
  );
  const profileView = () => {
    const r = viewRegion();
    return r?.kind === 'ready' ? r.values : null;
  };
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
      onOpenFriends={slots.openFriends}
      friendsPlaying={slots.playing?.()}
      matchActivity={slots.matchActivity?.()}
      leaderboard={slots.leaderboard?.()}
      profileView={profileView()}
      shareCopied={copied()}
      onSelectTab={setActiveTab}
      onOpenPrivacy={() => router.push('/profile/social-privacy')}
      onShareProfile={share}
      tabsContent={
        socialEnabled && myId().length > 0 ? (
          <SocialProfileTabsView
            userId={myId()}
            isOwnProfile
            activeTab={activeTab()}
            onTabChange={setActiveTab}
            profileView={profileView()}
            friendsPlaying={slots.playing?.()}
            recommendedFriends={slots.recommendedFriends?.()}
            matchActivity={slots.matchActivity?.(myId())}
            leaderboard={slots.leaderboard?.(myId())}
          />
        ) : undefined
      }
      onChangeAvatar={() => router.push('/profile/avatar')}
      onEditProfile={() => router.push('/profile/edit')}
      onOpenSettings={() => router.push('/more')}
      onChooseUsername={() => router.push('/profile/handle')}
      onRetry={() => void engine.refreshQueries()}
    />
  );
}
