import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import SessionProvider from './session-provider';

const ProfileFriendsScreen = deferredComponent(
  () => import('./profile-friends')
);
const FriendUserScreen = deferredComponent(() => import('./friend-user'));

export const FRIENDS_CLIENT = defineSubClient({
  name: 'friends',
  routes: [
    {
      path: '/profile/friends',
      component: ProfileFriendsScreen,
    },
    {
      path: '/profile/user/:userId',
      component: FriendUserScreen,
    },
  ],
  session: SessionProvider,
});
