import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { CheckoutReturnProvider } from './checkout-return';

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
