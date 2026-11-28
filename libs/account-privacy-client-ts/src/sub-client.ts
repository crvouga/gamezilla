import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { defineSubClient } from '@libs/sub-client-ts/client';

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
