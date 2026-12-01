import { describe, expect, mock, test } from 'bun:test';
import {
  BillingRequestError,
  billingFailureIn,
  billingFailureOfRejection,
} from '@libs/billing-client-ts/billing-request-error';
import { openCheckout } from '@libs/billing-client-ts/open-checkout';
import type { BillingOperationDeps } from '@libs/billing-client-ts/run-billing-operation';
import {
  runConfirmation,
  runProviderHandoff,
} from '@libs/billing-client-ts/run-billing-operation';
import {
  confirmCheckoutReturn,
  openBillingPortal,
  startCheckout,
} from '@libs/billing-shared-ts/billing-operations';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { OperationWatch } from '@pkgs/sync-engine-snapshots-client-ts/operation-observer';
import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';

describe('billing operation failures', () => {
  // regression: billing-checkout-failure-generic-copy
  test('each refusal reads as what the person is told', () => {
    expect(billingFailureOfRejection('has_membership')).toBe('has_membership');
    expect(billingFailureOfRejection('provider_unavailable')).toBe(
      'provider_unavailable'
    );
    expect(billingFailureOfRejection('membership_pending')).toBe(
      'provider_unavailable'
    );
    expect(billingFailureOfRejection('provider_returned_no_url')).toBe(
      'provider_unavailable'
    );
    expect(billingFailureOfRejection('requires_account')).toBe('failed');
    expect(billingFailureOfRejection('customer_taken')).toBe('failed');
    expect(billingFailureIn(new Error('other'))).toBeNull();
  });
});

describe('pressing subscribe', () => {
  // regression: billing-checkout-failure-keeps-awaiting-flag
  test('a checkout that never opened is no longer under way', async () => {
    const awaiting: boolean[] = [];
    const refresh = mock(() => undefined);
    const failure = new BillingRequestError(
      'provider_unavailable',
      'billing checkout refused'
    );
    await expect(
      openCheckout({
        setAwaiting: (value) => awaiting.push(value),
        start: () => Promise.reject(failure),
        open: () => Promise.resolve(),
        refresh,
      })
    ).rejects.toBe(failure);
    expect(awaiting).toEqual([true, false]);
    expect(refresh).not.toHaveBeenCalled();
  });

  test('an account that already has a membership looks for it', async () => {
    const refresh = mock(() => undefined);
    await expect(
      openCheckout({
        setAwaiting: () => undefined,
        start: () =>
          Promise.reject(
            new BillingRequestError('has_membership', 'billing checkout')
          ),
        open: () => Promise.resolve(),
        refresh,
      })
    ).rejects.toBeInstanceOf(BillingRequestError);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('an opened checkout stays under way', async () => {
    const awaiting: boolean[] = [];
    const open = mock((_url: string) => Promise.resolve());
    await openCheckout({
      setAwaiting: (value) => awaiting.push(value),
      start: () => Promise.resolve('https://pay.example/c'),
      open,
      refresh: () => undefined,
    });
    expect(awaiting).toEqual([true]);
    expect(open).toHaveBeenCalledWith('https://pay.example/c');
  });
});

type Script = readonly OperationOutcome<unknown>[];

function operationsOf(
  script: Script,
  handoffs = createBoundedCache<string, true>(8)
) {
  const time = createHarnessClock();
  const submitted: string[] = [];
  let step = 0;
  const watch: OperationWatch<unknown> = {
    getSnapshot: () => script[Math.min(step, script.length - 1)],
    subscribe: (listener) => {
      const handle = time.timers.setTimeout(() => {
        step += 1;
        listener();
      }, 1);
      return () => time.timers.clearTimeout(handle);
    },
  };
  const deps: BillingOperationDeps = {
    mutate: async () => {
      submitted.push(`op-${String(submitted.length + 1)}`);
      return { ok: true, mutationId: submitted.at(-1) ?? '' };
    },
    openOperation: () => watch as never,
    timers: time.timers,
    handoffs,
    waitMs: 10_000,
  };
  return { deps, time, submitted };
}

const OPENED: OperationOutcome<unknown> = {
  phase: 'needs_action',
  result: { provider: 'stub' },
  action: {
    kind: 'open_url',
    url: 'https://pay.example/c',
    expiresAtMs: 9_999_999,
  },
};

describe('a provider handoff', () => {
  test('waits for the server, then yields the expiring url', async () => {
    const { deps, time } = operationsOf([
      { phase: 'accepted', executing: false },
      OPENED,
    ]);
    const pending = runProviderHandoff(deps, startCheckout, {
      returnUrl: 'https://app.test/more/billing',
    });
    await Promise.resolve();
    time.clock.advance(1);
    expect(await pending).toBe('https://pay.example/c');
  });

  test('a refusal is reported as what the person is told', async () => {
    const { deps } = operationsOf([
      { phase: 'rejected', code: 'has_membership', message: 'already' },
    ]);
    const failure = await runProviderHandoff(deps, startCheckout, {
      returnUrl: 'https://app.test/more/billing',
    }).catch((error: unknown) => billingFailureIn(error));
    expect(failure).toBe('has_membership');
  });

  test('an expired capability is a retryable failure, never an openable url', async () => {
    const { deps } = operationsOf([{ phase: 'expired', result: {} }]);
    const failure = await runProviderHandoff(deps, openBillingPortal, {
      returnUrl: 'https://app.test/more/billing',
    }).catch((error: unknown) => billingFailureIn(error));
    expect(failure).toBe('expired');
  });

  test('an operation that never settles is reported as unavailable', async () => {
    const { deps, time } = operationsOf([{ phase: 'queued' }]);
    const pending = runProviderHandoff(deps, startCheckout, {
      returnUrl: 'https://app.test/more/billing',
    }).catch((error: unknown) => billingFailureIn(error));
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
    time.clock.advance(10_001);
    expect(await pending).toBe('provider_unavailable');
  });

  test('one operation hands its page over once, however often it is observed', async () => {
    const handoffs = createBoundedCache<string, true>(8);
    const first = operationsOf([OPENED], handoffs);
    expect(
      await runProviderHandoff(first.deps, startCheckout, {
        returnUrl: 'https://app.test/more/billing',
      })
    ).toBe('https://pay.example/c');
    const again = operationsOf([OPENED], handoffs);
    const failure = await runProviderHandoff(again.deps, startCheckout, {
      returnUrl: 'https://app.test/more/billing',
    }).catch((error: unknown) => billingFailureIn(error));
    expect(failure).toBe('failed');
    expect(first.submitted).toEqual(again.submitted);
  });
});

describe('a confirmation', () => {
  test('is true only when the operation succeeded confirmed', async () => {
    const yes = operationsOf([
      { phase: 'succeeded', result: { confirmed: true } },
    ]);
    expect(
      await runConfirmation(yes.deps, confirmCheckoutReturn, {
        sessionId: 'cs_1',
      })
    ).toBe(true);
    const no = operationsOf([
      { phase: 'succeeded', result: { confirmed: false } },
    ]);
    expect(
      await runConfirmation(no.deps, confirmCheckoutReturn, {
        sessionId: 'cs_1',
      })
    ).toBe(false);
  });

  test('a refusal or an unreachable provider is not a confirmation', async () => {
    const refused = operationsOf([
      { phase: 'rejected', code: 'provider_unavailable', message: 'down' },
    ]);
    expect(
      await runConfirmation(refused.deps, confirmCheckoutReturn, {
        sessionId: 'cs_1',
      })
    ).toBe(false);
  });
});
