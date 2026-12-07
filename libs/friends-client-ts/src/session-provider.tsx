import { NotificationSourceProvider } from '@libs/notifications-client-ts/notification-sources';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { ProfileScreenSlotsProvider } from '@libs/profile-client-ts/profile-screen-slots';
import { SearchResultSlotsProvider } from '@libs/search-client-ts/search-result-slots';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';

import { FriendRequestDecisionProvider } from './friend-request-decision-state';
import { FriendRequestsAside } from './friend-requests-aside';
import { FriendRequestsEntry } from './friend-requests-entry';
import { createFriendsNotificationProvider } from './friends-notification-provider';
import { FriendsProfileRoute } from './friends-profile-routes';
import { ProfileFriendsActions } from './profile-friends-actions-view';
import { ProfileFriendsPlaying } from './profile-friends-playing';
import {
  ProfileFriendsCount,
  ProfileFriendsStats,
} from './profile-friends-stats-view';
import { RecommendedFriendsSection } from './recommended-friends-section';
import { SearchFriendResultRow } from './search-friend-result-row';
import { useFriendsProfileNavigation } from './use-friends-profile-chrome';

const PROFILE_SLOTS = {
  stats: () => <ProfileFriendsStats />,
  count: () => <ProfileFriendsCount />,
  actions: () => <ProfileFriendsActions />,
  playing: () => <ProfileFriendsPlaying />,
  recommendedFriends: () => <RecommendedFriendsSection />,
  socialEnabled: true,
};

const SEARCH_SLOTS = {
  userRow: (user: UserSearchResult, query: string) => (
    <SearchFriendResultRow user={user} query={query} />
  ),
  aside: () => <FriendRequestsAside />,
  requests: () => <FriendRequestsEntry />,
};

export default function FriendsSession(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const navigate = useFriendsProfileNavigation();
  const canReceive = useCan(PERMISSION.notificationsReceive);
  const sources = createMemo(() =>
    canReceive() ? [createFriendsNotificationProvider()] : []
  );
  return (
    <NotificationSourceProvider sources={sources}>
      <FriendRequestDecisionProvider>
        <ProfileScreenSlotsProvider
          value={{
            ...PROFILE_SLOTS,
            openFriends: () => navigate(FriendsProfileRoute.Friends),
          }}
        >
          <SearchResultSlotsProvider value={SEARCH_SLOTS}>
            {props.children}
          </SearchResultSlotsProvider>
        </ProfileScreenSlotsProvider>
      </FriendRequestDecisionProvider>
    </NotificationSourceProvider>
  );
}
