import { afterEach, describe, expect, test } from 'bun:test';
import { openBillingPortal } from '@libs/billing-shared-ts/billing-operations';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { BillingEngine } from './billing-engine';
import { openBillingEngine } from './billing-engine';
import { linkCustomer, stubProvider } from './stub-provider';

const RETURN = { returnUrl: 'https://app.test/more/billing' };

let engine: BillingEngine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

async function portalFor(args: {
  readonly linked: boolean;
  readonly provider?: Partial<MembershipBilling>;
  readonly accountId?: string | null;
  readonly configured?: boolean;
}) {
  engine = await openBillingEngine({
    adapters:
      args.configured === false
        ? null
        : [
            stubProvider({
              openPortal: async (input) => ({
                url: `https://billing.test/portal/${input.customerId}`,
              }),
              ...args.provider,
            }),
          ],
    accountId: args.accountId === undefined ? 'acc_1' : args.accountId,
  });
  if (args.linked) await linkCustomer(engine.db, 'stub', 'cus_1');
  return engine.run(openBillingPortal, RETURN);
}

describe('openBillingPortal', () => {
  test('hands a linked customer the portal url as an expiring action', async () => {
    const result = await portalFor({ linked: true });
    expect(result.outcome).toMatchObject({
      phase: 'needs_action',
      result: { provider: 'stub' },
      action: { url: 'https://billing.test/portal/cus_1' },
    });
  });

  test('an account without a billing customer is told so', async () => {
    const result = await portalFor({ linked: false });
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'no_billing_customer',
    });
  });

  test('a provider that hands back no url is a definitive refusal', async () => {
    const result = await portalFor({
      linked: true,
      provider: { openPortal: async () => ({ url: '' }) },
    });
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'provider_returned_no_url',
    });
  });

  test('a provider outage is reported as unavailable', async () => {
    // regression: billing-provider-outage-500
    const result = await portalFor({
      linked: true,
      provider: {
        openPortal: async () => {
          throw new Error('connect ECONNREFUSED');
        },
      },
    });
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'provider_unavailable',
    });
  });

  test('an anonymous caller is refused at acceptance', async () => {
    const result = await portalFor({ linked: false, accountId: null });
    expect(result.refused?.code).toBe('requires_account');
  });

  test('unconfigured billing refuses at acceptance', async () => {
    const result = await portalFor({ linked: false, configured: false });
    expect(result.refused?.code).toBe('billing_not_configured');
  });

  test('a malformed return url is refused before the provider is asked', async () => {
    let asked = 0;
    engine = await openBillingEngine({
      adapters: [
        stubProvider({
          openPortal: async () => {
            asked += 1;
            return { url: 'https://x.test' };
          },
        }),
      ],
    });
    await linkCustomer(engine.db, 'stub', 'cus_1');
    const result = await engine.run(openBillingPortal, {
      returnUrl: 'not-a-url',
    });
    expect(result.refused?.code).toBe('INVALID_ARGS');
    expect(asked).toBe(0);
  });
});
