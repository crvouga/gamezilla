import { BILLING_CLIENT } from '@libs/billing-client-ts/sub-client';
import { createBillingServer } from '@libs/billing-server-ts/sub-server';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { BILLING_SUB } from '@libs/billing-shared-ts/sub';
import type { HarnessSlice } from '@libs/harness-ts/slices';
import {
  agePaymentRetention,
  makeMembershipPayment,
  pauseCancellation,
  paymentAfterDeletion,
  resumeCancellation,
} from './account-privacy';
import { BILLING_HARNESS_ACTIONS } from './billing-actions';
import {
  setupCancellationFeedback,
  shareCancellationFeedback,
  showSavedCancellationFeedback,
} from './cancellation-feedback';

export const BILLING_HARNESS_SLICE: HarnessSlice = {
  name: 'billing',
  sub: BILLING_SUB,
  client: BILLING_CLIENT,
  server: (deps) => createBillingServer(deps.billing, deps.externalReads),
  billingOffer: PLUS_MEMBERSHIP_OFFER,
  actions: [
    setupCancellationFeedback,
    shareCancellationFeedback,
    showSavedCancellationFeedback,
    ...BILLING_HARNESS_ACTIONS,
    pauseCancellation,
    resumeCancellation,
    paymentAfterDeletion,
    agePaymentRetention,
    makeMembershipPayment,
  ],
};
