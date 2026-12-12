import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { FormScreen } from '@pkgs/ui-root-client-ts/form-screen';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  type ConfigurationDraft,
  type ConfigurationField,
  SyntheticPopulationConfiguration,
} from './synthetic-population-configuration';
import { SyntheticPopulationDenial } from './synthetic-population-denial';
import { panelCrumbs } from './synthetic-population-frame';

export type SyntheticPopulationSettingsScreenViewProps = {
  /** Set when the person may not configure; replaces the screen. */
  readonly denial?: DenialView | undefined;
  /** The saved settings have been read, so the form can be edited. */
  readonly ready: boolean;
  /** The first read is under way. */
  readonly loading: boolean;
  /** The first read failed; its retry reads again. */
  readonly failed: boolean;
  readonly onRetry: () => void;
  /** The form as typed. */
  readonly fields: ConfigurationDraft;
  /** The typed settings are valid and known; otherwise Save is disabled. */
  readonly canSave: boolean;
  readonly onChangeField: (field: ConfigurationField, value: string) => void;
  /** Saves the typed settings; the footer shows progress, a toast the outcome. */
  readonly onSave: () => Promise<void>;
  /** Leaves the form without saving. */
  readonly onCancel: () => void;
};

function SettingsForm(
  props: SyntheticPopulationSettingsScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <FormScreen
      screenId="synthetic-population-settings"
      breadcrumbs={panelCrumbs([{ name: <Trans>Population settings</Trans> }])}
      submit={{
        label: t`Save synthetic population`,
        loadingLabel: t`Saving…`,
        successLabel: t`Population settings saved`,
        errorLabel: t`Couldn't save population settings`,
        operation: () => props.onSave(),
        get disabled() {
          return !props.canSave;
        },
        dataSet: { testid: 'synthetic-population-save' },
      }}
      cancel={{ label: t`Cancel`, onClick: () => props.onCancel() }}
    >
      <SyntheticPopulationConfiguration
        fields={props.fields}
        change={props.onChangeField}
      />
    </FormScreen>
  );
}

function SettingsWait(
  props: SyntheticPopulationSettingsScreenViewProps
): JSX.Element {
  return (
    <ContentScreen
      screenId="synthetic-population-settings"
      width="menu"
      breadcrumbs={panelCrumbs([{ name: <Trans>Population settings</Trans> }])}
    >
      <Show
        when={props.failed}
        fallback={
          <LoadingState
            variant="compact"
            caption={<Trans>Reading population settings…</Trans>}
          />
        }
      >
        <ErrorState
          variant="compact"
          title={<Trans>Population settings could not be loaded.</Trans>}
          body={<Trans>Check your connection and try again.</Trans>}
          retry={{ onClick: () => props.onRetry() }}
        />
      </Show>
    </ContentScreen>
  );
}

/**
 * `/admin/observatory/synthetic-users/settings`, presentational: the
 * desired synthetic population form, the only form on its screen, with
 * Save and Cancel in the footer. Until the saved settings are read it
 * shows loading or a retryable failure without the form, so nothing
 * unknown is saved over; its denied state replaces it.
 * `SyntheticPopulationSettingsScreen` wires it.
 */
export function SyntheticPopulationSettingsScreenView(
  props: SyntheticPopulationSettingsScreenViewProps
): JSX.Element {
  return (
    <Show
      when={props.denial}
      fallback={
        <Show when={props.ready} fallback={<SettingsWait {...props} />}>
          <SettingsForm {...props} />
        </Show>
      }
    >
      {(denial) => <SyntheticPopulationDenial denial={denial()} />}
    </Show>
  );
}
