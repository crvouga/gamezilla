import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useLingui as useLinguiRuntime } from '@pkgs/lingui-solid-client-ts/runtime';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { PrivacyActionAccess } from './privacy-action-access';
import { exportReadyByMs, formatPrivacyMoment } from './privacy-dates';
import type { ExportPhase } from './privacy-export-state';
import type { AccountPrivacyRow } from './use-account-privacy';

function ExportStatus(props: {
  readonly row: AccountPrivacyRow | null;
  readonly phase: ExportPhase;
}): JSX.Element {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const readyBy = () => {
    const ms = exportReadyByMs(props.row?.requested_at);
    return ms === null ? '' : formatPrivacyMoment(ms, i18n().locale);
  };
  return (
    <>
      <Show when={props.phase === 'preparing'}>
        <P testId="privacy-export-preparing">
          <Trans>
            Your personal-data export is being prepared. It will be ready within
            24 hours of asking.
          </Trans>
        </P>
        <P tone="secondary" testId="privacy-export-deadline">
          {t`Ready by ${readyBy()}`}
        </P>
      </Show>
      <Show when={props.phase === 'overdue'}>
        <Notice tone="warning" dataSet={{ testid: 'privacy-export-overdue' }}>
          {t`Your export is late: it was due by ${readyBy()}. You can ask again, which starts a new export.`}
        </Notice>
      </Show>
      <Show when={props.row?.export_status === 'ExportFailed'}>
        <Notice tone="error" dataSet={{ testid: 'privacy-export-failed' }}>
          <Trans>
            The export failed. You can ask again. No incomplete export is
            available.
          </Trans>
        </Notice>
      </Show>
    </>
  );
}

export type ExportChoiceProps = {
  readonly access: PrivacyActionAccess;
  readonly row: AccountPrivacyRow | null;
  readonly phase: ExportPhase;
  /** Why the last request was refused, with its way forward. */
  readonly denial?: DenialView | undefined;
  /** The replace-your-ready-export confirmation is open. */
  readonly replacing: boolean;
  /** Asks for a new export; rejects with the message the button shows. */
  readonly onRequest: () => Promise<void>;
  readonly onReviewReplace: () => void;
  readonly onCancelReplace: () => void;
};

function ExportRequestControl(props: {
  readonly choice: ExportChoiceProps;
  readonly request: ReturnType<typeof useMutationButton>;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show
        when={
          props.choice.access.kind === 'allowed' ||
          props.request.phase() !== 'idle'
        }
      >
        <Show
          when={props.choice.phase === 'readyToReplace'}
          fallback={
            <Button
              {...props.request.buttonProps}
              dataSet={{ testid: 'privacy-export-request' }}
            />
          }
        >
          <Button
            title={t`Request personal-data export`}
            intent="neutral"
            variant="outline"
            onClick={() => props.choice.onReviewReplace()}
            dataSet={{ testid: 'privacy-export-request' }}
          />
        </Show>
      </Show>
      <Show
        when={
          props.choice.access.kind === 'denied'
            ? props.choice.access.denial
            : undefined
        }
      >
        {(denial) => <DenialSurfaceView denial={denial()} variant="compact" />}
      </Show>
    </>
  );
}

export function ExportChoice(props: ExportChoiceProps): JSX.Element {
  const { t } = useLingui();
  const request: ReturnType<typeof useMutationButton> = useMutationButton({
    operation: () => props.onRequest(),
    get labels() {
      return {
        idle: t`Request personal-data export`,
        loading: t`Requesting…`,
        success: t`Export requested`,
        error: request.error()?.message ?? t`Couldn't request the export`,
      };
    },
  });
  return (
    <StackVertical gap="md">
      <ExportRequestControl choice={props} request={request} />
      <Show when={props.denial}>
        {(denial) => <DenialSurfaceView denial={denial()} variant="compact" />}
      </Show>
      <ExportStatus row={props.row} phase={props.phase} />
      <MutationModal
        visible={props.replacing}
        onClose={() => props.onCancelReplace()}
        title={t`Replace your ready export?`}
        message={t`Asking again replaces the export that is ready now, and it can no longer be downloaded. Download it first if you want to keep it.`}
        operation={() => props.onRequest()}
        submitLabel={t`Ask for a new export`}
        loadingLabel={t`Requesting…`}
        errorTitle={t`Couldn't ask for a new export`}
        successTitle={t`New export requested`}
        successBody={t`It will be ready within 24 hours.`}
        submitDataSet={{ testid: 'privacy-export-replace-confirm' }}
        dataSet={{ testid: 'privacy-export-replace-modal' }}
      />
    </StackVertical>
  );
}
