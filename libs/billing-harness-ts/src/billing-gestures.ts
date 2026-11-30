/**
 * What a person does on the billing screen and on the provider's hosted
 * pages: the pages' own `data-testid`s, a working test card, and the gestures
 * the billing actions share.
 */

import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
import { type ProductHarness, productExtra } from '@libs/harness-ts/harness';
import { partitioned, serverIds } from '@libs/harness-ts/observations';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { billingProviders } from './billing-provider-driver';
import { billingButtonEnabled } from './billing-reads';

export const BILLING_WAIT_MS = 20_000;

/**
 * The `data-testid`s of Stripe's hosted checkout and billing portal, as the
 * Stripe mock serves them.
 */
export const STRIPE_PAGE = {
  checkout: 'stripe-mock-checkout',
  checkoutCard: 'stripe-mock-card',
  checkoutExpiry: 'stripe-mock-exp',
  checkoutCvc: 'stripe-mock-cvc',
  checkoutZip: 'stripe-mock-zip',
  checkoutPay: 'stripe-mock-pay',
  checkoutCancel: 'stripe-mock-cancel',
  portalReturn: 'stripe-mock-portal-return',
  portalNotice: 'stripe-mock-portal-notice',
  portalCancelPlan: 'stripe-mock-portal-cancel-plan',
  portalCancelReason: (reason: string) => `stripe-mock-portal-reason-${reason}`,
  portalCancelConfirm: 'stripe-mock-portal-cancel-confirm',
  portalRenew: 'stripe-mock-portal-renew',
  portalUpdatePlan: 'stripe-mock-portal-update-plan',
  portalPriceOption: (lookupKey: string) =>
    `stripe-mock-portal-price-option-${lookupKey}`,
  portalContinue: 'stripe-mock-portal-continue',
  portalConfirmUpdate: 'stripe-mock-portal-confirm-update',
  portalAddPaymentMethod: 'stripe-mock-portal-add-payment-method',
  portalCard: 'stripe-mock-portal-card',
  portalExpiry: 'stripe-mock-portal-exp',
  portalCvc: 'stripe-mock-portal-cvc',
  portalZip: 'stripe-mock-portal-zip',
  portalSaveCard: 'stripe-mock-portal-save-card',
  portalPayInvoice: 'stripe-mock-portal-pay-invoice',
} as const;

/** A working test card, as a person types it into a card form. */
export const TEST_CARD = {
  number: '4242424242424242',
  expiry: '12 / 34',
  cvc: '123',
  zip: '94107',
} as const;

/** Full-page checkout replaces the actor's document on a native browser. */
async function waitForBillingOrigin(
  s: ProductHarness,
  actorId: string,
  origin: string
) {
  const browser = s.actors.get(actorId)?.browser;
  await browser?.waitForNavigation(
    (href) => URL.canParse(href) && new URL(href).origin === origin,
    BILLING_WAIT_MS
  );
}

/** Wait for the provider to hand the person back to the billing screen. */
export async function backOnBilling(s: ProductHarness, actorId: string) {
  const host = productExtra(s).ui;
  if (host.kind === 'bun-webview')
    await waitForBillingOrigin(s, actorId, host.webOrigin);
  const ui = await actorUi(s, actorId);
  await ui
    .get(STRIPE_PAGE.checkout)
    .expect.hidden({ timeoutMs: BILLING_WAIT_MS });
  await ui
    .get(Handles.billingScreen)
    .expect.visible({ timeoutMs: BILLING_WAIT_MS });
}

/**
 * Press one of the billing screen's own buttons once it accepts a press. Each
 * stays disabled on its "Opening…" face for a moment after it opened the
 * provider's page, and a press on a disabled button does nothing, so a person
 * back from the provider waits for it, as this does.
 */
export async function pressBillingButton(
  s: ProductHarness,
  actorId: string,
  which: 'subscribe' | 'manage'
): Promise<void> {
  await pollUntil(
    s,
    async () => ((await billingButtonEnabled(s, actorId, which)) ? true : null),
    {
      maxMs: BILLING_WAIT_MS,
      description: `the billing ${which} button to accept a press`,
    }
  );
  const ui = await actorUi(s, actorId);
  await ui
    .get(
      which === 'subscribe' ? Handles.billingSubscribe : Handles.billingManage
    )
    .tap({ timeoutMs: BILLING_WAIT_MS });
  const http = productExtra(s).http;
  if (http.kind === 'stack')
    await waitForBillingOrigin(s, actorId, http.billingOrigin);
}

/** Keep a slow provider unconfirmed through the app's return-time lookup too. */
function holdConfirmationLookups(s: ProductHarness): void {
  const cut = new Set(partitioned(s));
  for (const provider of billingProviders(s).all()) {
    if (!cut.has(`${provider.netNode}|${s.harness.loadBalancer.id}`)) continue;
    for (const server of serverIds(s)) {
      s.session.network.partition(server, provider.netNode);
      s.harness.partition(server, provider.netNode);
    }
  }
}

/** On the provider's open checkout: type the working card and pay. */
export async function payOnCheckoutPage(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui
    .get(STRIPE_PAGE.checkoutCard)
    .input(TEST_CARD.number, { timeoutMs: BILLING_WAIT_MS });
  await ui.get(STRIPE_PAGE.checkoutExpiry).input(TEST_CARD.expiry);
  await ui.get(STRIPE_PAGE.checkoutCvc).input(TEST_CARD.cvc);
  await ui.get(STRIPE_PAGE.checkoutZip).input(TEST_CARD.zip);
  holdConfirmationLookups(s);
  await ui.get(STRIPE_PAGE.checkoutPay).tap({ timeoutMs: BILLING_WAIT_MS });
}
