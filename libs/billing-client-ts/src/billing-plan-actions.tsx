import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  CreditCardIcon,
  KeyRoundIcon,
  RefreshCwIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { BillingDeparture } from './billing-departure';

import { billingFailureIn } from './billing-request-error';
import type { BillingView } from './billing-view-model';

export type BillingActions = {
  readonly subscribe: (allowDeparture: () => void) => Promise<void>;
  readonly manage: (allowDeparture: () => void) => Promise<void>;
  readonly unlock: () => void;
  readonly checkAgain: () => void;
  readonly restore?: () => Promise<void>;
};

function useSubscribeButton(props: {
  readonly view: BillingView;
  readonly trialDays: number;
  readonly actions: BillingActions;
}): UseMutationButtonResult {
  const { t } = useLingui();
  const button: UseMutationButtonResult = useMutationButton({
    operation: (allowDeparture) => props.actions.subscribe(allowDeparture),
    get disabled() {
      return props.view.notice === 'offline';
    },
    labels: {
      get idle() {
        return props.trialDays > 0
          ? t`Start ${props.trialDays}-day free trial`
          : t`Subscribe`;
      },
      get loading() {
        return t`Opening…`;
      },
      get success() {
        return t`Opening…`;
      },
      get error() {
        const failure = billingFailureIn(button.error());
        if (failure === 'has_membership')
          return t`You already have a membership`;
        if (failure === 'provider_unavailable' || failure === 'expired')
          return t`Try again in a moment`;
        return t`Couldn't open checkout`;
      },
    },
  });
  return button;
}

function useManageButton(props: {
  readonly view: BillingView;
  readonly actions: BillingActions;
}): UseMutationButtonResult {
  const { t } = useLingui();
  const button: UseMutationButtonResult = useMutationButton({
    operation: (allowDeparture) => props.actions.manage(allowDeparture),
    labels: {
      get idle() {
        return props.view.state === 'delinquent'
          ? t`Update payment method`
          : t`Manage subscription`;
      },
      get loading() {
        return t`Opening…`;
      },
      get success() {
        return t`Opening…`;
      },
      get error() {
        const failure = billingFailureIn(button.error());
        return failure === 'provider_unavailable' || failure === 'expired'
          ? t`Try again in a moment`
          : t`Couldn't open billing`;
      },
    },
  });
  return button;
}

function useRestoreButton(props: {
  readonly view: BillingView;
  readonly restore: () => Promise<void>;
}): UseMutationButtonResult {
  const { t } = useLingui();
  return useMutationButton({
    operation: () => props.restore(),
    get disabled() {
      return props.view.notice === 'offline';
    },
    labels: {
      get idle() {
        return t`Restore purchases`;
      },
      get loading() {
        return t`Restoring…`;
      },
      get success() {
        return t`Restored`;
      },
      get error() {
        return t`Couldn't restore purchases`;
      },
    },
  });
}

function RestoreButton(props: {
  readonly view: BillingView;
  readonly restore: () => Promise<void>;
}): JSX.Element {
  const button = useRestoreButton(props);
  return (
    <Button
      {...button.buttonProps}
      icon={RefreshCwIcon}
      intent="neutral"
      variant="outline"
      fullWidth
    />
  );
}

export function BillingPlanActions(props: {
  readonly view: BillingView;
  readonly trialDays: number;
  readonly actions: BillingActions;
}): JSX.Element {
  const { t } = useLingui();
  const subscribe = useSubscribeButton(props);
  const manage = useManageButton(props);
  const delinquent = (): boolean => props.view.state === 'delinquent';
  return (
    <StackVertical gap="sm">
      <Show when={props.view.checkAgain}>
        <Button
          title={t`Check again`}
          icon={RefreshCwIcon}
          fullWidth
          onClick={() => props.actions.checkAgain()}
          dataSet={{ testid: Handles.billingCheckAgain }}
        />
      </Show>
      <Show when={props.view.primary === 'subscribe'}>
        <Button
          {...subscribe.buttonProps}
          fullWidth
          dataSet={{ testid: Handles.billingSubscribe }}
        />
        <BillingDeparture button={subscribe} opening="checkout" />
      </Show>
      <Show when={props.actions.restore && props.view.tier === 'free'}>
        {(_) =>
          props.actions.restore ? (
            <RestoreButton view={props.view} restore={props.actions.restore} />
          ) : null
        }
      </Show>
      <Show when={props.view.primary === 'unlock' && props.view.unlockLabel}>
        {(label) => (
          <Button
            title={label()}
            icon={KeyRoundIcon}
            fullWidth
            onClick={() => props.actions.unlock()}
            dataSet={{ testid: Handles.billingUnlock }}
          />
        )}
      </Show>
      <Show when={props.view.manage}>
        <Button
          {...manage.buttonProps}
          icon={CreditCardIcon}
          intent={delinquent() ? 'primary' : 'neutral'}
          variant={delinquent() ? 'solid' : 'outline'}
          fullWidth
          dataSet={{ testid: Handles.billingManage }}
        />
        <BillingDeparture button={manage} opening="portal" />
      </Show>
    </StackVertical>
  );
}
