import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';
import { prefetchAvatarStyles } from './avatar-style';
import ProfileScreen from './profile';
import ProfileAvatarScreen from './profile-avatar';
import ProfileEditScreen from './profile-edit';
import ProfileHandleScreen from './profile-handle';
import SessionProvider from './session-provider';
/** @jsxImportSource @solidjs/web */
/**
 * What profile contributes to a client app: the profile tab and the screens
 * that edit a person's name and face, the profile row provider, and the
 * bridge that publishes the account face into the shell's global menu.
 */

import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';

/** Read inside the tab memo, so the label follows the active locale. */
function profileTabLabel(): string {
  const { t } = useLingui();
  return t`Profile`;
}

export const PROFILE_CLIENT = defineSubClient({
  name: 'profile',
  routes: [
    { path: '/profile', tab: true, component: ProfileScreen },
    { path: '/profile/edit', component: ProfileEditScreen },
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
      // Settings opens from Profile, so Profile stays the current tab there.
      alsoActiveUnder: ['/more'],
    },
  ],
  session: SessionProvider,
  prefetch: prefetchAvatarStyles,
});
