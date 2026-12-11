import { NotificationSourceProvider } from '@libs/notifications-client-ts/notification-sources';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { ProfileScreenSlotsProvider } from '@libs/profile-client-ts/profile-screen-slots';
import { SearchResultSlotsProvider } from '@libs/search-client-ts/search-result-slots';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';

import { FriendRequestDecisionProvider } from './friend-request-decision-state';
import { createFriendsNotificationProvider } from './friends-notification-provider';
import { FriendsProfileRoute } from './friends-profile-routes';
import { NoFriendRequests } from './no-friend-requests';
import type { ProfileFriendsActions as ProfileFriendsActionsType } from './profile-friends-actions-view';
import type { RecommendedFriendsSection as RecommendedFriendsSectionType } from './recommended-friends-section';
import { useFriendsProfileNavigation } from './use-friends-profile-chrome';

const SILENT_FALLBACK = { fallback: () => null };

const FriendRequestsAside = deferredComponent(
  () => import('./friend-requests-aside'),
  'FriendRequestsAside',
  SILENT_FALLBACK
);
const FriendRequestsEntry = deferredComponent(
  () => import('./friend-requests-entry'),
  'FriendRequestsEntry',
  { fallback: () => <NoFriendRequests /> }
);
const ProfileFriendsActions: typeof ProfileFriendsActionsType =
  deferredComponent(
    () => import('./profile-friends-actions-view'),
    'ProfileFriendsActions',
    SILENT_FALLBACK
  );
const ProfileFriendsPlaying = deferredComponent(
  () => import('./profile-friends-playing'),
  'ProfileFriendsPlaying',
  SILENT_FALLBACK
);
const ProfileFriendsCount = deferredComponent(
  () => import('./profile-friends-stats-view'),
  'ProfileFriendsCount',
  { fallback: () => <Text variant="stat">–</Text> }
);
const ProfileFriendsStats = deferredComponent(
  () => import('./profile-friends-stats-view'),
  'ProfileFriendsStats',
  SILENT_FALLBACK
);
const RecommendedFriendsSection: typeof RecommendedFriendsSectionType =
  deferredComponent(
    () => import('./recommended-friends-section'),
    'RecommendedFriendsSection',
    SILENT_FALLBACK
  );
const SearchFriendResultRow = deferredComponent(
  () => import('./search-friend-result-row'),
  'SearchFriendResultRow',
  SILENT_FALLBACK
);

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
  suggestions: () => <RecommendedFriendsSection />,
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
