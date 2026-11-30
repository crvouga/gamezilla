import { describe, expect, test } from 'bun:test';
import {
  checkoutSessionId,
  confirmCheckoutReturn,
} from '@libs/billing-client-ts/confirm-checkout-return';

describe('confirmCheckoutReturn', () => {
  test('a paid return with a checkout id confirms it and refreshes', async () => {
    const seen: string[] = [];
    let refreshed = 0;
    const confirmed = await confirmCheckoutReturn({
      params: { checkout: 'paid', session_id: 'cs_123' },
      confirm: async (sessionId) => {
        seen.push(sessionId);
        return true;
      },
      refresh: () => {
        refreshed += 1;
      },
    });
    expect(confirmed).toBe(true);
    expect(seen).toEqual(['cs_123']);
    expect(refreshed).toBe(1);
  });

  test('a return that names no checkout waits for the provider', async () => {
    let called = 0;
    const confirmed = await confirmCheckoutReturn({
      params: { checkout: 'paid' },
      confirm: async () => {
        called += 1;
        return true;
      },
      refresh: () => {},
    });
    expect(confirmed).toBe(false);
    expect(called).toBe(0);
  });

  test("Stripe's unreplaced token is not a checkout id", () => {
    expect(
      checkoutSessionId({ session_id: '{CHECKOUT_SESSION_ID}' })
    ).toBeNull();
  });

  test('an unconfirmed checkout does not refresh', async () => {
    let refreshed = 0;
    const confirmed = await confirmCheckoutReturn({
      params: { session_id: 'cs_open' },
      confirm: async () => false,
      refresh: () => {
        refreshed += 1;
      },
    });
    expect(confirmed).toBe(false);
    expect(refreshed).toBe(0);
  });
});
