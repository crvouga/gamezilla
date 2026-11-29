import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const PrivacyScreen = deferredComponent(
  () => import('./privacy-screen'),
  'PrivacyScreen'
);

export const ACCOUNT_PRIVACY_CLIENT = defineSubClient({
  name: 'account-privacy',
  routes: [
    {
      path: '/profile/privacy',
      component: PrivacyScreen,
    },
    {
      path: '/profile/privacy/export/:accountId',
      component: PrivacyScreen,
    },
  ],
});
