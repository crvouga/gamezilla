import { ACCOUNT_PRIVACY_HARNESS_SLICE } from '@libs/account-privacy-harness-ts/account-privacy-harness-slice';
import { BILLING_HARNESS_SLICE } from '@libs/billing-harness-ts/billing-harness-slice';
import { defineProductSystem } from '@libs/harness-ts/define-product-system';
import type { OpenHarnessOptions } from '@libs/harness-ts/mode';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { openHarness as openSystemHarness } from '@libs/harness-ts/open-harness';
import { composeHarnessSlices } from '@libs/harness-ts/slices';

const BILLING_SYSTEM = defineProductSystem(
  composeHarnessSlices('billing', [
    ACCOUNT_PRIVACY_HARNESS_SLICE,
    BILLING_HARNESS_SLICE,
  ])
);

export function openHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openSystemHarness(BILLING_SYSTEM, options);
}
