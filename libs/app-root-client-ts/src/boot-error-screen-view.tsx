import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CodeBlock } from '@pkgs/ui-root-client-ts/code-block';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { FeedbackIcon } from '@pkgs/ui-root-client-ts/icons';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch } from 'solid-js';

export type LocalDatabaseBootErrorKind = 'stuck' | 'otherTab' | 'failed';

export type LocalDatabaseBootErrorScreenViewProps = {
  readonly kind: LocalDatabaseBootErrorKind;
  /** The open error's message, shown as a detail under the actions when `kind` is `failed`. */
  readonly message: string;
  readonly onReload: () => void;
  readonly onReset: () => Promise<void>;
  /** Open a bug report; it runs apart from the app that failed to start. */
  readonly onReportBug: () => void;
};

function BootErrorTitle(props: {
  readonly kind: LocalDatabaseBootErrorKind;
}): JSX.Element {
  const productName = PRODUCT_NAME;
  return (
    <Switch fallback={<Trans>Could not start local database</Trans>}>
      <Match when={props.kind === 'otherTab'}>
        <Trans>{productName} is open in another tab</Trans>
      </Match>
      <Match when={props.kind === 'stuck'}>
        <Trans>App failed to start</Trans>
      </Match>
    </Switch>
  );
}

function BootErrorBody(
  props: Pick<LocalDatabaseBootErrorScreenViewProps, 'kind'>
): JSX.Element {
  return (
    <Switch
      fallback={
        <Trans>
          The app could not open its saved data on this device. Reload to try
          again; reloading keeps your local data.
        </Trans>
      }
    >
      <Match when={props.kind === 'stuck'}>
        <Trans>
          The app could not open its saved data. Close other tabs running this
          app, then reload. Reloading keeps your local data.
        </Trans>
      </Match>
      <Match when={props.kind === 'otherTab'}>
        <Trans>
          Another tab stopped sharing saved data. Close the other app tabs, then
          reload this one. Reloading keeps your local data.
        </Trans>
      </Match>
    </Switch>
  );
}

/**
 * Full-screen boot failure of this device's local database, presentational:
 * reload first, with a separately confirmed local reset when another tab
 * stopped sharing the database, and a way to report the bug.
 * `LocalDatabaseBootErrorScreen` classifies
 * the error and runs the recovery.
 */
export function LocalDatabaseBootErrorScreenView(
  props: LocalDatabaseBootErrorScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  const [confirmReset, setConfirmReset] = createSignal(false);
  return (
    <StackVertical grow align="center" justify="center">
      <ErrorState
        dataSet={{ component: 'LocalDatabaseBootErrorScreen' }}
        title={<BootErrorTitle kind={props.kind} />}
        body={<BootErrorBody kind={props.kind} />}
        retry={{
          label: t`Reload app`,
          onClick: () => props.onReload(),
        }}
        secondary={
          props.kind === 'otherTab'
            ? {
                label: t`Reset local data`,
                onClick: () => setConfirmReset(true),
              }
            : undefined
        }
        details={
          <StackVertical gap="md">
            <StackHorizontal justify="center">
              <Button
                title={t`Send feedback`}
                intent="neutral"
                variant="ghost"
                startIcon={<FeedbackIcon size="sm" />}
                onClick={() => props.onReportBug()}
              />
            </StackHorizontal>
            <Show when={props.kind === 'failed'}>
              <CodeBlock wrap aria-label={t`Error message`}>
                {props.message}
              </CodeBlock>
            </Show>
          </StackVertical>
        }
      />
      <MutationModal
        visible={confirmReset()}
        onClose={() => setConfirmReset(false)}
        title={t`Reset data on this device?`}
        message={t`Changes that have not synced and progress saved only on this device will be permanently lost. Data already synced to your account stays available. Try closing other app tabs and reloading first.`}
        operation={() => props.onReset()}
        submitLabel={t`Reset and reload`}
        variant="destructive"
        loadingLabel={t`Resetting local data…`}
        successTitle={t`Local data reset`}
        successBody={t`Reload the app to continue.`}
        errorTitle={t`Could not reset local data`}
      />
    </StackVertical>
  );
}
