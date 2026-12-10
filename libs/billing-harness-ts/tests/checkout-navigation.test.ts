import { expect, test } from 'bun:test';
import { subscribeToPlus } from '@libs/billing-harness-ts/billing-actions';
import { TEST_CARD } from '@libs/billing-harness-ts/billing-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { productHarnessDouble } from './product-harness-double';

const app = 'http://127.0.0.1:34305';
const stripe = 'http://127.0.0.1:34310';

type CheckoutState = {
  destination: string;
  loaded: string;
  membership: string;
  readonly values: string[];
};

const BILLING_SCREEN_NODES = new Set<string>([
  Handles.billingSubscribe,
  Handles.billingStatus,
]);

function shownOnBilling(state: CheckoutState, id: string): boolean {
  return state.loaded.startsWith(app) && BILLING_SCREEN_NODES.has(id);
}

function checkoutDriver(state: CheckoutState) {
  return {
    get: (id: string) => ({
      tap: async () => {
        state.destination =
          id === Handles.billingSubscribe
            ? stripe + '/c/pay/cs_test_person'
            : app + '/more/billing';
      },
      input: async (value: string) => {
        if (
          state.loaded !== state.destination ||
          !state.loaded.startsWith(stripe + '/')
        ) {
          throw new Error(
            `node ${id} input: the checkout document is unavailable`
          );
        }
        state.values.push(value);
      },
      expect: {
        visible: async () => {
          expect(state.loaded).toBe(state.destination);
        },
        hidden: async () => {},
      },
      isVisible: async () => shownOnBilling(state, id),
      attribute: async (name: string) =>
        shownOnBilling(state, id) &&
        id === Handles.billingStatus &&
        name === 'data-state'
          ? state.membership
          : null,
      text: async () => 'paid',
    }),
  };
}

function checkoutBrowser(state: CheckoutState) {
  return {
    waitForNavigation: async (match: (url: string) => boolean) => {
      expect(match(state.loaded)).toBe(false);
      expect(match(state.destination)).toBe(true);
      state.loaded = state.destination;
      return state.loaded;
    },
  };
}

function checkoutWorld(state: CheckoutState): ProductHarness {
  return productHarnessDouble({
    actors: new Map([
      ['alice', { ui: checkoutDriver(state), browser: checkoutBrowser(state) }],
    ]),
    session: {
      ports: {
        http: { kind: 'stack', billingOrigin: stripe },
        ui: { kind: 'bun-webview', webOrigin: app },
      },
      scheduler: { virtual: true, starvedAdvances: () => 0 },
      advanceTime: async () => {
        expect(state.loaded).toBe(app + '/more/billing');
        state.membership = 'trialing';
      },
      waitForIdle: async () => {},
      network: { partitions: () => [] },
    },
    harness: { billing: { all: () => [] } },
  });
}

// regression: checkout-input-during-document-replacement
// regression: billing-resubscribe-completes-on-grace-access
// regression: billing-checkout-navigation-fake-lacks-node-visibility
test('a returning subscriber reaches Stripe before typing and waits for the new membership', async () => {
  const state: CheckoutState = {
    destination: app,
    loaded: app,
    membership: 'ended',
    values: [],
  };
  await Promise.resolve(subscribeToPlus.act(checkoutWorld(state), 'alice'));
  expect(state.membership).toBe('trialing');
  expect(state.values).toEqual([
    TEST_CARD.number,
    TEST_CARD.expiry,
    TEST_CARD.cvc,
    TEST_CARD.zip,
  ]);
  expect(state.loaded).toBe(app + '/more/billing');
});
