import { expect } from 'bun:test';
import {
  cutOffPaymentProvider,
  openBilling,
  providerEvent,
  releasePaymentConfirmations,
  subscribeToPlus,
} from '@libs/billing-harness-ts/billing-actions';
import {
  billingButtonVisible,
  billingNotice,
  billingTier,
} from '@libs/billing-harness-ts/billing-reads';
import { letTimePass } from '@libs/harness-ts/actions';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { Given, Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { focusActor } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

const DAY_MS = 24 * 60 * 60 * 1000;
const SHOWN_WAIT = { maxMs: 30_000, stepMs: 1_000 } as const;

async function runOutUnreached(w: HarnessWorld, actor: Actor): Promise<void> {
  await w.s.apply(cutOffPaymentProvider);
  await w.s.apply(providerEvent, actor, 'run_out_period');
}

Given('the payment provider cannot be reached', async (w) => {
  await w.s.apply(cutOffPaymentProvider);
});

Given('the payment provider can be reached again', async (w) => {
  await w.s.apply(releasePaymentConfirmations);
});

Given(
  "{actor}'s billing period has run out while the payment provider cannot be reached",
  async (w, actor: Actor) => {
    await runOutUnreached(w, actor);
  }
);

Given(
  "{actor}'s paid access has stopped after {int} days past the period end without reaching the payment provider",
  async (w, actor: Actor, days: number) => {
    await w.s.apply(signInWithGoogle, actor);
    await w.s.apply(openBilling, actor);
    await w.s.apply(subscribeToPlus, actor);
    await runOutUnreached(w, actor);
    await w.s.apply(letTimePass, days * DAY_MS);
    await w.s.apply(openBilling, actor);
    await w.s.apply(focusActor, actor);
    await w.s.until((harness) => billingTier(harness, actor), {
      ...SHOWN_WAIT,
      pred: (shown) => shown === 'free',
    });
  }
);

Then(
  '{actor} is told their membership could not be confirmed yet',
  async (w, actor: Actor) => {
    await w.s.apply(openBilling, actor);
    await w.s.until((harness) => billingNotice(harness, actor), {
      ...SHOWN_WAIT,
      pred: (notice) => notice === 'unverified',
    });
    expect(await w.s.read(billingButtonVisible, actor, 'checkAgain')).toBe(
      true
    );
  }
);
