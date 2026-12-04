import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';
import { prefetchAvatarStyles } from './avatar-style';
import SessionProvider from './session-provider';

function profileTabLabel(): string {
  const { t } = useLingui();
  return t`Profile`;
}

const ProfileScreen = deferredComponent(
  () => import('./profile-screen'),
  'ProfileScreen'
);
const ProfileEditScreen = deferredComponent(() => import('./profile-edit'));
const ProfileDetailsScreen = deferredComponent(
  () => import('./profile-details')
);
const SocialPrivacyScreen = deferredComponent(() => import('./social-privacy'));
const ProfileHandleScreen = deferredComponent(() => import('./profile-handle'));
const ProfileAvatarScreen = deferredComponent(() => import('./profile-avatar'));

export const PROFILE_CLIENT = defineSubClient({
  name: 'profile',
  routes: [
    { path: '/profile', tab: true, component: ProfileScreen },
    { path: '/profile/edit', component: ProfileEditScreen },
    { path: '/profile/details', component: ProfileDetailsScreen },
    { path: '/profile/social-privacy', component: SocialPrivacyScreen },
    { path: '/profile/handle', component: ProfileHandleScreen },
    { path: '/profile/avatar', component: ProfileAvatarScreen },
  ],
  tabs: [
    {
      name: 'ProfileTab',
      href: '/profile',
      order: 3,
      label: profileTabLabel,
      Icon: ProfileArt,
      testID: Handles.tabProfile,
      alsoActiveUnder: ['/more'],
    },
  ],
  session: SessionProvider,
  prefetch: prefetchAvatarStyles,
});
