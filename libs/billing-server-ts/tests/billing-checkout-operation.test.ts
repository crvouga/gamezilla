import { afterEach, describe, expect, test } from 'bun:test';
import { startCheckout } from '@libs/billing-shared-ts/billing-operations';
import type {
  MembershipBilling,
  MembershipChange,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { BillingEngine } from './billing-engine';
import { openBillingEngine } from './billing-engine';
import {
  linkCustomer,
  membershipStatuses,
  stubProvider,
} from './stub-provider';

const RETURN = { returnUrl: 'https://app.test/more/billing' };

let engine: BillingEngine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

type Caller = 'anonymous' | 'no_customer' | 'customer';
type Answer = 'ok' | 'empty_url' | 'throws';

async function checkoutFor(caller: Caller, answer: Answer) {
  const calls: string[] = [];
  const provider = stubProvider({
    startCheckout: async (input) => {
      calls.push(`checkout:${String(input.customerId)}`);
      if (answer === 'throws') throw new Error('provider down');
      return {
        kind: 'checkout',
        customerId: input.customerId ?? 'cus_new',
        url: answer === 'empty_url' ? '' : 'https://pay.test/cs_1',
      };
    },
  });
  engine = await openBillingEngine({
    adapters: [provider],
    accountId: caller === 'anonymous' ? null : 'acc_1',
  });
  if (caller === 'customer')
    await linkCustomer(engine.db, 'stub', 'cus_linked');
  const result = await engine.run(startCheckout, RETURN);
  return { result, calls, notified: engine.notified };
}

describe('startCheckout, caller × provider answer', () => {
  test('an anonymous caller is refused at acceptance and the provider is never asked', async () => {
    const { result, calls } = await checkoutFor('anonymous', 'ok');
    expect(result.refused?.code).toBe('requires_account');
    expect(calls).toEqual([]);
  });

  test('a first checkout links the new customer, notifies the link and hands over the url', async () => {
    const { result, calls, notified } = await checkoutFor('no_customer', 'ok');
    expect(calls).toEqual(['checkout:null']);
    expect(result.outcome).toMatchObject({
      phase: 'needs_action',
      result: { provider: 'stub' },
      action: { kind: 'open_url', url: 'https://pay.test/cs_1' },
    });
    expect(notified).toEqual(['acc_1:billing:customer:auth_external_accounts']);
    expect(
      await engine!.db.query(
        sql<{
          external_id: string;
        }>`SELECT external_id FROM auth_external_accounts WHERE user_id = ${'acc_1'}`
      )
    ).toEqual([{ external_id: 'cus_new' }]);
  });

  test('a linked customer is reused without notifying', async () => {
    const { result, calls, notified } = await checkoutFor('customer', 'ok');
    expect(calls).toEqual(['checkout:cus_linked']);
    expect(result.outcome?.phase).toBe('needs_action');
    expect(notified).toEqual([]);
  });

  test('a provider that hands back no url is a definitive refusal', async () => {
    const { result } = await checkoutFor('customer', 'empty_url');
    expect(result.outcome).toEqual({
      phase: 'rejected',
      code: 'provider_returned_no_url',
      message: 'Billing checkout URL missing.',
    });
  });

  test('a provider outage is reported as unavailable and links nothing', async () => {
    // regression: billing-provider-outage-500
    const { result, notified } = await checkoutFor('no_customer', 'throws');
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'provider_unavailable',
    });
    expect(notified).toEqual([]);
    expect(
      await engine!.db.query(
        sql<{ id: string }>`SELECT id FROM auth_external_accounts`
      )
    ).toEqual([]);
  });
});

describe('startCheckout, request validity', () => {
  test('a malformed return url is refused before anything is accepted', async () => {
    const calls: string[] = [];
    engine = await openBillingEngine({
      adapters: [
        stubProvider({
          startCheckout: async (input) => {
            calls.push(String(input.customerId));
            return { kind: 'checkout', customerId: 'c', url: 'https://x.test' };
          },
        }),
      ],
    });
    const result = await engine.run(startCheckout, { returnUrl: 'not-a-url' });
    expect(result.refused?.code).toBe('INVALID_ARGS');
    expect(calls).toEqual([]);
  });

  test('unconfigured billing refuses at acceptance', async () => {
    engine = await openBillingEngine({ adapters: null });
    const result = await engine.run(startCheckout, RETURN);
    expect(result.refused?.code).toBe('billing_not_configured');
  });
});

describe('two first checkouts at once', () => {
  test('the second runs after the first and reuses the customer it linked', async () => {
    // regression: billing-concurrent-first-checkout-500
    const calls: (string | null)[] = [];
    const provider = stubProvider({
      startCheckout: async (input: StartCheckoutInput) => {
        calls.push(input.customerId);
        return {
          kind: 'checkout',
          customerId: input.customerId ?? 'cus_1',
          url: `https://pay.test/${input.customerId ?? 'cus_1'}`,
        };
      },
    });
    engine = await openBillingEngine({ adapters: [provider] });
    const first = await engine.submit(startCheckout, RETURN);
    const second = await engine.submit(startCheckout, RETURN);
    await engine.settle();
    const urls = [
      await engine.outcomeOf(startCheckout, first.mutationId),
      await engine.outcomeOf(startCheckout, second.mutationId),
    ].map((outcome) =>
      outcome.phase === 'needs_action' ? outcome.action.url : outcome.phase
    );
    expect(urls).toEqual(['https://pay.test/cus_1', 'https://pay.test/cus_1']);
    expect(calls).toEqual([null, 'cus_1']);
    expect(
      await engine.db.query(
        sql<{
          external_id: string;
        }>`SELECT external_id FROM auth_external_accounts WHERE user_id = ${'acc_1'}`
      )
    ).toEqual([{ external_id: 'cus_1' }]);
  });

  test('a customer linked while the provider was minting one is adopted', async () => {
    const calls: (string | null)[] = [];
    let linkedBy: (() => Promise<void>) | null = null;
    const provider = stubProvider({
      startCheckout: async (input: StartCheckoutInput) => {
        calls.push(input.customerId);
        if (input.customerId === null) await linkedBy?.();
        return {
          kind: 'checkout',
          customerId: input.customerId ?? 'cus_minted',
          url: `https://pay.test/${input.customerId ?? 'cus_minted'}`,
        };
      },
    });
    engine = await openBillingEngine({ adapters: [provider] });
    linkedBy = () => linkCustomer(engine!.db, 'stub', 'cus_other');
    const result = await engine.run(startCheckout, RETURN);
    expect(calls).toEqual([null, 'cus_other']);
    expect(result.outcome).toMatchObject({
      phase: 'needs_action',
      action: { url: 'https://pay.test/cus_other' },
    });
  });
});

describe('a payment the provider has not confirmed to the app yet', () => {
  test('opens no second checkout and says the membership is pending', async () => {
    const live: MembershipChange = {
      provider: 'stub',
      customerId: 'cus_paid',
      subscriptionId: 'sub_paid',
      offerPriceKey: 'subscription_monthly',
      membership: {
        status: 'trialing',
        periodEndMs: 1_900_000_000_000,
        endsAtPeriodEnd: false,
      },
    };
    engine = await openBillingEngine({
      adapters: [
        stubProvider({
          startCheckout: async (): Promise<StartCheckoutResult> => ({
            kind: 'live_membership',
            customerId: 'cus_paid',
            change: live,
          }),
          readMembership: async () => live,
        }),
      ],
    });
    await linkCustomer(engine.db, 'stub', 'cus_paid');
    const result = await engine.run(startCheckout, RETURN);
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'membership_pending',
    });
    expect(await membershipStatuses(engine.db)).toEqual(['trialing']);
    expect(engine.notified).toEqual([
      'acc_1:billing:membership:billing_subscriptions',
    ]);
  });

  test('an account that already has a live membership is refused without asking a provider', async () => {
    const calls: string[] = [];
    engine = await openBillingEngine({
      adapters: [
        stubProvider({
          startCheckout: async () => {
            calls.push('checkout');
            return { kind: 'checkout', customerId: 'c', url: 'https://x.test' };
          },
        }),
      ],
    });
    await engine.db.run(
      sql`INSERT INTO billing_subscriptions (id, account_id, provider, provider_subscription_id, status, current_period_end) VALUES (${'stub:sub_1'}, ${'acc_1'}, ${'stub'}, ${'sub_1'}, ${'active'}, ${'2999-01-01T00:00:00.000Z'})`
    );
    const result = await engine.run(startCheckout, RETURN);
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'has_membership',
    });
    expect(calls).toEqual([]);
  });
});

describe('moving between providers', () => {
  function provider(
    id: string,
    calls: string[],
    over: Partial<MembershipBilling> = {}
  ): MembershipBilling {
    return stubProvider({
      provider: id,
      startCheckout: async (input) => {
        calls.push(`${id}:checkout`);
        return {
          kind: 'checkout',
          customerId: input.customerId ?? `cus_${id}`,
          url: `https://${id}.test/pay`,
        };
      },
      closeCheckouts: async (customerId) => {
        calls.push(`${id}:close:${customerId}`);
        return null;
      },
      ...over,
    });
  }

  test('a checkout at the new provider first closes the ones open at the old', async () => {
    const calls: string[] = [];
    engine = await openBillingEngine({
      adapters: [provider('old', calls), provider('new', calls)],
      checkout: 'new',
    });
    await linkCustomer(engine.db, 'old', 'cus_old');
    const result = await engine.run(startCheckout, RETURN);
    expect(result.outcome?.phase).toBe('needs_action');
    expect(calls).toEqual(['old:close:cus_old', 'new:checkout']);
  });

  test('a payment taken at the old provider opens no checkout at the new one', async () => {
    const calls: string[] = [];
    const paid: MembershipChange = {
      provider: 'old',
      customerId: 'cus_old',
      subscriptionId: 'sub_old',
      offerPriceKey: null,
      membership: {
        status: 'active',
        periodEndMs: null,
        endsAtPeriodEnd: false,
      },
    };
    engine = await openBillingEngine({
      adapters: [
        provider('old', calls, {
          closeCheckouts: async () => paid,
          readMembership: async () => paid,
        }),
        provider('new', calls),
      ],
      checkout: 'new',
    });
    await linkCustomer(engine.db, 'old', 'cus_old');
    const result = await engine.run(startCheckout, RETURN);
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'membership_pending',
    });
    expect(calls).toEqual([]);
    expect(await membershipStatuses(engine.db)).toEqual(['active']);
  });

  test('an old provider that cannot be reached opens no checkout anywhere', async () => {
    const calls: string[] = [];
    engine = await openBillingEngine({
      adapters: [
        provider('old', calls, {
          closeCheckouts: async () => {
            throw new Error('old provider down');
          },
        }),
        provider('new', calls),
      ],
      checkout: 'new',
    });
    await linkCustomer(engine.db, 'old', 'cus_old');
    const result = await engine.run(startCheckout, RETURN);
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'provider_unavailable',
    });
    expect(calls).toEqual([]);
  });
});
