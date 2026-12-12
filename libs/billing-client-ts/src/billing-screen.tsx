import { useClientConfig } from '@libs/app-config-client-ts/use-client-config';
import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { useCurrentUser } from '@libs/auth-client-ts/use-current-user';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { useUnlock } from '@libs/permissions-client-ts/unlock';
import { useCan, useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useHostingInvite } from '@libs/spaces-client-ts/hosting-invite';
import {
  CHECKOUT_RETURN_PARAM,
  isPaidCheckoutReturn,
} from '@pkgs/billing-root-shared-ts/checkout-return';
import type { StoreBillingPort } from '@pkgs/billing-root-shared-ts/store-billing-port';
import { createTimedValue, useClock } from '@pkgs/clock-client-ts/solid';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import { useLingui as useLinguiRuntime } from '@pkgs/lingui-solid-client-ts/runtime';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import {
  useLocalSearchParams,
  usePathname,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { useOpenExternalUrl } from '@pkgs/ui-root-client-ts/external-url';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  type Setter,
  untrack,
} from 'solid-js';
import { BillingScreenView } from './billing-screen-view';
import type { BillingView, BillingViewInput } from './billing-view-model';
import { billingViewChangesAtMs, buildBillingView } from './billing-view-model';
import { CancellationFeedbackSection } from './cancellation-feedback-section';
import { type CheckoutReturn, useCheckoutReturn } from './checkout-return';
import { confirmCheckoutReturn } from './confirm-checkout-return';
import { openCheckout } from './open-checkout';
import { usePlusWelcome } from './plus-welcome';
import { PlusWelcomeModal } from './plus-welcome-modal';
import { plusWelcomeDue } from './plus-welcome-state';
import {
  useConfirmCheckout,
  useManageSubscription,
  useSubscribe,
} from './use-billing-operations';
import { useMyMembershipRow } from './use-billing-summary';
import { useProviderMembershipCheck } from './use-provider-membership-check';

function useBillingView(
  subscribe: Accessor<Decision>,
  checkoutReturn: CheckoutReturn
): Accessor<BillingView> {
  const membership = useMyMembershipRow();
  const currentUser = useCurrentUser();
  const { config } = useClientConfig();
  const engine = useSyncEngine();
  const unlock = useUnlock();
  const env = useOptionalClientEnv();
  const storeBilling = env?.storeBilling;
  const billingAvailable =
    storeBilling !== undefined || env?.hostedBillingAvailable !== false;
  const canView = useCan(PERMISSION.billingView);
  const canManage = useCan(PERMISSION.billingManage);
  const input = createTimedValue(
    (nowMs): BillingViewInput => ({
      canView: canView(),
      canSubscribe: billingAvailable && subscribe().allowed,
      canManage: billingAvailable && canManage(),
      subscribeUnlockLabel: billingAvailable
        ? (unlock.label(subscribe()) ?? null)
        : null,
      hasCustomer:
        currentUser.billingCustomerId !== null ||
        (storeBilling !== undefined && membership.row() !== null),
      row: membership.row(),
      nowMs,
      graceMs: config().billing_grace_period_ms,
      confirmedAtMs: engine.status().lastSyncedAtMs,
      online: engine.status().online,
      loading:
        membership.loading() ||
        currentUser.isLoading ||
        !checkoutReturn.ready(),
      checkoutReturnedAtMs: checkoutReturn.returnedAtMs(),
    }),
    billingViewChangesAtMs
  );
  return createMemo(() => {
    const view = buildBillingView(input());
    return billingAvailable ? view : { ...view, showPricing: false };
  });
}

function useCheckoutReturnTracking(): CheckoutReturn {
  const checkoutReturn = useCheckoutReturn();
  const params = useLocalSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const clock = useClock();
  const confirm = useConfirmCheckout();
  const engine = useSyncEngine();
  createEffect(
    () => isPaidCheckoutReturn(params()[CHECKOUT_RETURN_PARAM]),
    (paidReturn) => {
      if (!paidReturn) return;
      const query = untrack(params);
      if (untrack(checkoutReturn.returnedAtMs) === null) {
        checkoutReturn.mark(clock.now());
      }
      router.replace(untrack(pathname));
      void confirmCheckoutReturn({
        params: query,
        confirm,
        refresh: () => void engine.refreshQueries(),
      });
    }
  );
  return checkoutReturn;
}

function useAwaitingPlusClear(
  view: Accessor<BillingView>,
  invite: ReturnType<typeof useHostingInvite>
): Setter<boolean> {
  const [awaitingPlus, setAwaitingPlus] = createSignal(false);
  createEffect(
    () => awaitingPlus() && view().tier === 'paid',
    (paid) => {
      if (!paid) return;
      invite.clear();
      setAwaitingPlus(false);
    }
  );
  return setAwaitingPlus;
}

function useClearShownCheckoutReturn(
  view: Accessor<BillingView>,
  checkoutReturn: CheckoutReturn
): void {
  createEffect(
    () => {
      const state = view().state;
      if (checkoutReturn.returnedAtMs() === null) return false;
      return !(state === 'loading' || state === 'none' || state === 'ended');
    },
    (membershipShown) => {
      if (membershipShown) checkoutReturn.clear();
    }
  );
}

function dateFormatterFor(readLocale: () => string): (ms: number) => string {
  return (ms) =>
    dateTimeFormat(readLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(ms));
}

type CheckoutActions = {
  readonly startCheckout: (allowDeparture: () => void) => Promise<void>;
  readonly manage: (allowDeparture: () => void) => Promise<void>;
  readonly checkAgain: () => void;
  readonly restore?: () => Promise<void>;
};

async function verifyStorePurchase(args: {
  readonly storeBilling: StoreBillingPort;
  readonly confirm: (sessionId: string, provider?: string) => Promise<boolean>;
  readonly refresh: () => void;
  readonly setAwaitingPlus: Setter<boolean>;
  readonly accountId: string;
}): Promise<void> {
  const proof = await args.storeBilling.purchase({
    priceKey: PLUS_MEMBERSHIP_OFFER.defaultPriceKey,
    accountId: args.accountId,
  });
  if (proof === null) return;
  args.setAwaitingPlus(true);
  const confirmed = await args.confirm(proof.token, args.storeBilling.provider);
  if (confirmed) await args.storeBilling.finishTransaction(proof);
  args.refresh();
}

async function restoreStorePurchases(args: {
  readonly storeBilling: StoreBillingPort;
  readonly confirm: (sessionId: string, provider?: string) => Promise<boolean>;
  readonly refresh: () => void;
}): Promise<void> {
  const purchases = await args.storeBilling.restore();
  for (const proof of purchases) {
    const confirmed = await args.confirm(
      proof.token,
      args.storeBilling.provider
    );
    if (confirmed) await args.storeBilling.finishTransaction(proof);
  }
  args.refresh();
}

function runSubscribeAction(args: {
  readonly storeBilling: StoreBillingPort | undefined;
  readonly accountId: string;
  readonly origin: () => string;
  readonly confirm: (sessionId: string, provider?: string) => Promise<boolean>;
  readonly subscribe: (input: {
    readonly returnUrl: string;
  }) => Promise<string>;
  readonly openExternalUrl: (url: string) => Promise<void>;
  readonly refresh: () => void;
  readonly setAwaitingPlus: Setter<boolean>;
  readonly allowDeparture: () => void;
}): Promise<void> {
  if (args.storeBilling !== undefined) {
    if (args.accountId.length === 0) {
      return Promise.reject(new Error('Sign in to subscribe'));
    }
    return verifyStorePurchase({
      storeBilling: args.storeBilling,
      confirm: args.confirm,
      refresh: args.refresh,
      setAwaitingPlus: args.setAwaitingPlus,
      accountId: args.accountId,
    });
  }
  return openCheckout({
    setAwaiting: args.setAwaitingPlus,
    start: () =>
      args.subscribe({
        returnUrl: `${args.origin()}${PLUS_MEMBERSHIP_OFFER.portal.defaultReturnUrlPath}`,
      }),
    open: (url) => {
      args.allowDeparture();
      return args.openExternalUrl(url);
    },
    refresh: args.refresh,
  });
}

function useCheckoutActions(
  setAwaitingPlus: Setter<boolean>,
  checkoutReturn: CheckoutReturn,
  checkWithProvider: ReturnType<typeof useProviderMembershipCheck>
): CheckoutActions {
  const env = useOptionalClientEnv();
  const storeBilling = env?.storeBilling;
  const currentUser = useCurrentUser();
  const subscribe = useSubscribe();
  const confirm = useConfirmCheckout();
  const hostedManage = useManageSubscription();
  const openExternalUrl = useOpenExternalUrl();
  const engine = useSyncEngine();
  const clock = useClock();
  const refresh = (): void => {
    void engine.refreshQueries();
  };
  const startCheckout = (allowDeparture: () => void): Promise<void> =>
    runSubscribeAction({
      storeBilling,
      accountId: currentUser.id,
      origin: () => env?.origin() ?? '',
      confirm,
      subscribe,
      openExternalUrl,
      refresh,
      setAwaitingPlus,
      allowDeparture,
    });
  const manage = (allowDeparture: () => void): Promise<void> =>
    storeBilling !== undefined && env?.hostedBillingAvailable === false
      ? storeBilling.openManagement()
      : hostedManage(allowDeparture);
  const checkAgain = (): void => {
    checkoutReturn.mark(clock.now());
    refresh();
    void checkWithProvider();
  };
  return {
    startCheckout,
    manage,
    checkAgain,
    ...(storeBilling !== undefined
      ? {
          restore: () =>
            restoreStorePurchases({ storeBilling, confirm, refresh }),
        }
      : {}),
  };
}

/** `/more/billing`: wires `BillingScreenView` to membership, permissions and checkout. */
export function BillingScreen(): JSX.Element {
  const subscribeDecision = useDecision(PERMISSION.billingSubscribe);
  const checkoutReturn = useCheckoutReturnTracking();
  const view = useBillingView(subscribeDecision, checkoutReturn);
  const checkWithProvider = useProviderMembershipCheck(view);
  const { i18n } = useLinguiRuntime();
  const unlock = useUnlock();
  const invite = useHostingInvite();
  const welcome = usePlusWelcome();
  const setAwaitingPlus = useAwaitingPlusClear(view, invite);
  const { startCheckout, manage, checkAgain, restore } = useCheckoutActions(
    setAwaitingPlus,
    checkoutReturn,
    checkWithProvider
  );
  useClearShownCheckoutReturn(view, checkoutReturn);

  return (
    <BillingScreenView
      cancellationFeedback={<CancellationFeedbackSection />}
      view={view()}
      offer={PLUS_MEMBERSHIP_OFFER}
      locale={i18n().locale}
      formatDate={dateFormatterFor(() => i18n().locale)}
      actions={{
        subscribe: startCheckout,
        manage,
        unlock: () => unlock.run(subscribeDecision()),
        checkAgain,
        ...(restore !== undefined ? { restore } : {}),
      }}
      welcome={
        <PlusWelcomeModal
          open={plusWelcomeDue({
            state: view().state,
            welcomed: welcome.welcomed(),
          })}
          onClose={() => welcome.dismiss()}
        />
      }
    />
  );
}
