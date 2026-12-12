import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

import { FriendsCountPlaceholder } from './friends-count-placeholder';

export const DeferredFriendsCount = deferredComponent(
  () => import('./profile-friends-stats-view'),
  'ProfileFriendsCount',
  { fallback: () => <FriendsCountPlaceholder /> }
);
