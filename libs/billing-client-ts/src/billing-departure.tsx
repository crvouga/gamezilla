import { Handles } from '@libs/test-ids-shared-ts/handles';
import { requestBugReport } from '@pkgs/feedback-client-ts/request-bug-report';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { BlockingSurface } from '@pkgs/ui-root-client-ts/blocking-surface';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { UseMutationButtonResult } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { billingFailureIn } from './billing-request-error';

type DepartureProps = {
  button: UseMutationButtonResult;
  opening: 'checkout' | 'portal';
};

function DepartureFailure(
  props: DepartureProps & { close: () => void }
): JSX.Element {
  const { t } = useLingui();
  const failure = () => billingFailureIn(props.button.error());
  const title = (): string =>
    props.opening === 'checkout'
      ? t`Couldn't open checkout`
      : t`Couldn't open billing`;
  const explanation = (): string => {
    if (failure() === 'has_membership')
      return t`This account already has a membership. Looking for it now. Go back to billing to check its status.`;
    if (failure() === 'expired')
      return t`The payment page timed out before it opened. Nothing was charged. Try again to get a fresh one.`;
    if (failure() === 'provider_unavailable')
      return t`The payment provider can't be reached right now. Nothing was charged by this request. Try again in a moment.`;
    return t`We couldn't open the payment provider's page. Check your connection and try again. If this keeps happening, report a bug so we can investigate.`;
  };
  return (
    <ErrorState
      title={title()}
      body={explanation()}
      dataSet={{
        testid: Handles.billingActionFailure,
        failure: failure() ?? 'failed',
      }}
      retry={{
        label: t`Try again`,
        onClick: () => {
          void props.button.run();
        },
      }}
      secondary={{ label: t`Back to billing`, onClick: props.close }}
      details={
        <Button
          title={t`Report a bug`}
          variant="outline"
          onClick={() => {
            props.close();
            requestBugReport();
          }}
        />
      }
    />
  );
}

/** Keep checkout and portal handoffs isolated from other app actions. */
export function BillingDeparture(props: DepartureProps): JSX.Element {
  const { t } = useLingui();
  const failed = (): boolean => props.button.feedback() === 'error';
  const close = (): void => {
    if (failed()) props.button.reset();
  };
  return (
    <BlockingSurface
      visible={props.button.feedback() !== 'idle'}
      label={
        failed()
          ? props.opening === 'checkout'
            ? t`Couldn't open checkout`
            : t`Couldn't open billing`
          : t`Opening payment provider`
      }
      onRequestClose={close}
      busy={!failed()}
    >
      <Show
        when={failed()}
        fallback={<LoadingState caption={t`Opening payment provider…`} />}
      >
        <DepartureFailure
          button={props.button}
          opening={props.opening}
          close={close}
        />
      </Show>
    </BlockingSurface>
  );
}
