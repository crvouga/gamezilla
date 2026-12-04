import type { HarnessBillingFault } from '@libs/harness-ts/billing';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { NotificationPolicy } from '@pkgs/harness-root-shared-ts/notification-policy';
import type Stripe from 'stripe';
import { type BillingWorld, customerOf } from './billing-world';
import type { BillingOperationName } from './billing-world-operations';

const RETURN_URL = 'https://app.test/more/billing';

const WORKING_CARD = '4242424242424242';

const ENDED: ReadonlySet<string> = new Set([
  'canceled',
  'unpaid',
  'incomplete_expired',
]);

const NOTIFICATION_SETTLE_MS = 3 * 60 * 60 * 1000;

export type BillingStep =
  | { readonly kind: 'start-checkout' }
  | { readonly kind: 'pay-at-provider' }
  | { readonly kind: 'return-from-checkout' }
  | { readonly kind: 'app-asks' }
  | { readonly kind: 'cancel-now' }
  | { readonly kind: 'cancel-at-period-end' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'period-ends' }
  | { readonly kind: 'provider-fault'; readonly fault: HarnessBillingFault }
  | { readonly kind: 'time-passes'; readonly ms: number };

async function ask(
  world: BillingWorld,
  name: BillingOperationName,
  args: unknown = {}
): Promise<number> {
  const status = await world.operate(name, args);
  world.answers.push(status);
  return status;
}

export async function providerSubscriptionsOf(
  world: BillingWorld
): Promise<readonly Stripe.Subscription[]> {
  const customer = await customerOf(world);
  if (customer === null) return [];
  const listed = await world.provider.stripe.subscriptions.list({
    customer,
    status: 'all',
    limit: 100,
  });
  return listed.data;
}

async function liveSubscription(
  world: BillingWorld
): Promise<Stripe.Subscription | null> {
  return (
    (await providerSubscriptionsOf(world)).find(
      (subscription) => !ENDED.has(subscription.status)
    ) ?? null
  );
}

async function payAtProvider(world: BillingWorld): Promise<void> {
  const customer = await customerOf(world);
  if (customer === null) return;
  const sessions = await world.provider.stripe.checkout.sessions.list({
    customer,
    limit: 100,
  });
  const open = sessions.data.find((session) => session.status === 'open');
  if (open === undefined) return;
  const response = await world.provider.fetch(
    `${world.provider.origin}/__admin/checkout/sessions/${open.id}/complete`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ card: WORKING_CARD }),
    }
  );
  if (!response.ok) {
    throw new Error(
      `billing world: paying ${open.id} → ${String(response.status)}: ${await response.text()}`
    );
  }
  await response.body?.cancel();
  world.paidSessions.push(open.id);
}

async function returnFromCheckout(world: BillingWorld): Promise<void> {
  const sessionId = world.paidSessions.at(-1);
  if (sessionId === undefined) return;
  await ask(world, 'checkout/return', { sessionId });
}

function periodEndMs(subscription: Stripe.Subscription): number {
  return (subscription.items.data[0]?.current_period_end ?? 0) * 1000;
}

type ProviderChangeStep = Extract<
  BillingStep,
  {
    readonly kind:
      | 'cancel-now'
      | 'cancel-at-period-end'
      | 'resume'
      | 'period-ends';
  }
>;

type ProviderChange = (
  world: BillingWorld,
  subscription: Stripe.Subscription
) => Promise<void>;

const PROVIDER_CHANGES: {
  readonly [Kind in ProviderChangeStep['kind']]: ProviderChange;
} = {
  'cancel-now': async (world, { id }) => {
    await world.provider.stripe.subscriptions.cancel(id);
  },
  'cancel-at-period-end': async (world, { id }) => {
    await world.provider.stripe.subscriptions.update(id, {
      cancel_at_period_end: true,
    });
  },
  resume: async (world, { id }) => {
    await world.provider.stripe.subscriptions.update(id, {
      cancel_at_period_end: false,
    });
  },
  'period-ends': async (world, subscription) => {
    const ahead = periodEndMs(subscription) - world.provider.now() + 1000;
    if (ahead > 0) await world.provider.advanceClock(ahead);
  },
};

async function runProviderChange(
  world: BillingWorld,
  step: ProviderChangeStep
): Promise<void> {
  const subscription = await liveSubscription(world);
  if (subscription === null) return;
  await PROVIDER_CHANGES[step.kind](world, subscription);
}

async function runStep(world: BillingWorld, step: BillingStep): Promise<void> {
  switch (step.kind) {
    case 'start-checkout':
      await ask(world, 'checkout', { returnUrl: RETURN_URL });
      return;
    case 'pay-at-provider':
      await payAtProvider(world);
      return;
    case 'return-from-checkout':
      await returnFromCheckout(world);
      return;
    case 'app-asks':
      await ask(world, 'membership/refresh');
      return;
    case 'provider-fault':
      await world.provider.injectFault(step.fault);
      return;
    case 'time-passes':
      await world.session.advanceTime(step.ms);
      return;
    default:
      await runProviderChange(world, step);
      return;
  }
}

export const billingStep = defineAction({
  name: 'billingStep',
  act: async (world: BillingWorld, step: BillingStep) => {
    await runStep(world, step);
  },
});

export const useNotificationPolicy = defineAction({
  name: 'useNotificationPolicy',
  act: (world: BillingWorld, policy: NotificationPolicy) => {
    world.notifications.setPolicy(policy);
  },
});

export const providerRecovers = defineAction({
  name: 'providerRecovers',
  act: async (world: BillingWorld) => {
    await world.provider.clearFaults();
    await world.session.advanceTime(NOTIFICATION_SETTLE_MS);
  },
});

export const appReconciles = defineAction({
  name: 'appReconciles',
  act: async (world: BillingWorld) => {
    await ask(world, 'membership/refresh');
  },
});
