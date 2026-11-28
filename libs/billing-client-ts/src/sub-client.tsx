import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { CheckoutReturnProvider } from './checkout-return';
/** @jsxImportSource @solidjs/web */
/**
 * What billing contributes to a client app: the membership screen, and the
 * session's memory of a paid checkout return. Nothing about membership
 * reaches the shell's chrome.
 */

import { defineSubClient } from '@libs/sub-client-ts/client';

const BillingScreen = deferredComponent(
  () => import('./billing-screen'),
  'BillingScreen'
);

export const BILLING_CLIENT = defineSubClient({
  name: 'billing',
  routes: [
    {
      path: '/more/billing',
      component: BillingScreen,
    },
  ],
  session: CheckoutReturnProvider,
});
