import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  ActivityIcon,
  BugIcon,
  CreditCardIcon,
  InfoIcon,
  SmartphoneIcon,
  UserIcon,
  Volume2Icon,
  VolumeXIcon,
  WifiIcon,
  WifiOffIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { ThemePreferenceRow } from '@pkgs/ui-root-client-ts/theme-controls';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import { Loading, Show } from 'solid-js';

import { useConnectivityStatusLabel } from './connection-copy';

const RangeControl = deferredComponent(
  () => import('@pkgs/ui-root-client-ts/range-control'),
  'RangeControl'
);

export type SettingsScreenViewProps = {
  /** Whether in-app sound effects are muted. */
  readonly muted: boolean;
  readonly onMutedChange: (muted: boolean) => void;
  /** How loud the sound effects are, from 0 to 100 percent. */
  readonly volume: number;
  readonly onVolumeChange: (percent: number) => void;
  readonly connectivity: StatusDotStatus;
  /** Whether the person chose to work offline. */
  readonly offline: boolean;
  /** Whether the Billing row is offered (a permission decision). */
  readonly canViewBilling: boolean;
  /** The app version, shown on the About row. */
  readonly version: string;
  /** Bug reports kept on this device until they can be sent. */
  readonly bugReportsWaiting: number;
  /**
   * Shake to report, on unless the person turned it `off`. `unavailable` on
   * a device that cannot feel a shake, which is offered no switch;
   * `needs-permission` while the phone asks the person first and has no
   * answer yet; `refused` once the person or the phone said no.
   */
  readonly shakeToReport:
    | 'on'
    | 'off'
    | 'needs-permission'
    | 'refused'
    | 'unavailable';
  readonly onShakeToReportChange: (on: boolean) => void;
  /** The person asks the phone to ask them. */
  readonly onAllowShakeToReport: () => void;
  readonly onReportBug: () => void;
  readonly onOfflineChange: (offline: boolean) => void;
  /** Open a settings sub-screen. */
  readonly onNavigate: (href: Href) => void;
};

function AccountSection(props: SettingsScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection title={t`Your account`} description={t`Sign-in and devices`}>
      <MenuRow
        title={t`Account`}
        caption={t`Sign-in, devices and privacy`}
        leading={<UserIcon />}
        href="/more/account"
        onClick={() => props.onNavigate('/more/account')}
        dataSet={{ testid: 'settings-account' }}
      />
      <MenuRow
        title={t`Usage`}
        caption={t`Daily limits and extra plays`}
        href="/more/usage"
        onClick={() => props.onNavigate('/more/usage')}
      />
      <Show when={props.canViewBilling}>
        <MenuRow
          title={t`Billing`}
          caption={t`Plan and subscription`}
          leading={<CreditCardIcon />}
          href="/more/billing"
          onClick={() => props.onNavigate('/more/billing')}
          dataSet={{ testid: Handles.settingsBilling }}
        />
      </Show>
    </MenuSection>
  );
}

const VOLUME_STEP = 10;

function VolumeRow(props: SettingsScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const percent = (): string => t`${props.volume} percent`;
  return (
    <MenuRow
      title={t`Volume`}
      value={percent()}
      leading={<Volume2Icon />}
      caption={
        <Loading fallback={null}>
          <RangeControl
            label={t`Volume`}
            min={0}
            max={100}
            step={VOLUME_STEP}
            value={props.volume}
            valueText={percent()}
            onInput={props.onVolumeChange}
            dataSet={{ testid: Handles.settingsVolumeControl }}
          />
        </Loading>
      }
      dataSet={{ testid: Handles.settingsVolume }}
    />
  );
}

function PreferencesSection(props: SettingsScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection title={t`Preferences`} description={t`On this device`}>
      <ThemePreferenceRow />
      <MenuRow
        title={t`Sound effects`}
        leading={
          <Show when={props.muted} fallback={<Volume2Icon />}>
            <VolumeXIcon />
          </Show>
        }
        trailing={
          <Switch
            value={!props.muted}
            onValueChange={(on) => props.onMutedChange(!on)}
            aria-label={t`Sound effects`}
            dataSet={{ testid: Handles.soundEffectsSwitch }}
          />
        }
        dataSet={{ testid: Handles.settingsSound }}
      />
      <Show when={!props.muted}>
        <VolumeRow {...props} />
      </Show>
    </MenuSection>
  );
}

function ConnectionSection(props: SettingsScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const status = useConnectivityStatusLabel();
  return (
    <MenuSection title={t`Connection`} description={t`Online play and sync`}>
      <MenuRow
        title={t`Connection status`}
        caption={t`Sync and diagnostics`}
        value={status(props.connectivity)}
        leading={<ActivityIcon />}
        href="/more/troubleshooting"
        onClick={() => props.onNavigate('/more/troubleshooting')}
        dataSet={{ testid: Handles.settingsConnection }}
      />
      <MenuRow
        title={t`Work offline`}
        caption={
          props.offline
            ? t`Multiplayer is off; changes wait on this device`
            : t`Disconnects multiplayer; changes wait on this device`
        }
        leading={
          <Show when={props.offline} fallback={<WifiIcon />}>
            <WifiOffIcon />
          </Show>
        }
        trailing={
          <Switch
            value={props.offline}
            onValueChange={props.onOfflineChange}
            aria-label={t`Work offline`}
            dataSet={{ testid: Handles.settingsWorkOfflineSwitch }}
          />
        }
        dataSet={{ testid: Handles.settingsWorkOffline }}
      />
    </MenuSection>
  );
}

function HelpSection(props: SettingsScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const waiting = (): string =>
    props.bugReportsWaiting === 1
      ? t`1 bug report is waiting to be sent`
      : t`${props.bugReportsWaiting} bug reports are waiting to be sent`;
  return (
    <MenuSection title={t`Help and about`}>
      <MenuRow
        title={t`Report a bug`}
        caption={
          props.bugReportsWaiting > 0
            ? waiting()
            : t`A screenshot and debug info go with it`
        }
        leading={<BugIcon />}
        onClick={props.onReportBug}
        dataSet={{ testid: Handles.settingsReportBug }}
      />
      <Show when={props.shakeToReport !== 'unavailable'}>
        <MenuRow
          title={t`Shake to report a bug`}
          caption={
            props.shakeToReport === 'refused'
              ? t`This phone did not allow it. You can still report a bug from here.`
              : t`Shake your phone to open a bug report`
          }
          leading={<SmartphoneIcon />}
          trailing={
            <Switch
              value={props.shakeToReport !== 'off'}
              onValueChange={props.onShakeToReportChange}
              aria-label={t`Shake to report a bug`}
              dataSet={{ testid: Handles.settingsShakeToReportSwitch }}
            />
          }
          dataSet={{ testid: Handles.settingsShakeToReport }}
        />
      </Show>
      <Show when={props.shakeToReport === 'needs-permission'}>
        <MenuRow
          title={t`Allow shaking`}
          caption={t`This phone asks before the app may notice shaking`}
          leading={<SmartphoneIcon />}
          onClick={props.onAllowShakeToReport}
          dataSet={{ testid: Handles.settingsShakeToReportAllow }}
        />
      </Show>
      <MenuRow
        title={t`About`}
        value={props.version}
        leading={<InfoIcon />}
        href="/more/about"
        onClick={() => props.onNavigate('/more/about')}
        dataSet={{ testid: Handles.settingsAbout }}
      />
    </MenuSection>
  );
}

/**
 * The Settings screen, presentational: the account, preferences, connection
 * and help entries, each opening its own screen.
 */
export function SettingsScreenView(
  props: SettingsScreenViewProps
): JSX.Element {
  return (
    <MenuScreen
      screenId="more"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Settings</Trans> },
      ]}
    >
      <AccountSection {...props} />
      <PreferencesSection {...props} />
      <ConnectionSection {...props} />
      <HelpSection {...props} />
    </MenuScreen>
  );
}
