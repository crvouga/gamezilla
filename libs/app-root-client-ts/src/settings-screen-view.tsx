import { Handles } from '@libs/test-ids-shared-ts/handles';
import { SoundPreferenceRows } from '@pkgs/design-system-client-ts/sound-controls';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { CoachDownload } from '@pkgs/tts-root-client-ts/coach-download';
import {
  ActivityIcon,
  ChevronRightIcon,
  CreditCardIcon,
  FeedbackIcon,
  InfoIcon,
  UserIcon,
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
import { Show } from 'solid-js';

import { useConnectivityStatusLabel } from './connection-copy';
import { ConnectionValue } from './connection-value';

export type SettingsScreenViewProps = {
  readonly connectivity: StatusDotStatus;
  readonly offline: boolean;
  readonly coach?: CoachDownload | null | undefined;
  readonly repairCoach?: (() => void) | undefined;
  readonly canViewBilling: boolean;
  readonly version: string;
  readonly bugReportsWaiting: number;
  readonly onReportBug: () => void;
  readonly onOfflineChange: (offline: boolean) => void;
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
        iconTone="brand"
        href="/more/account"
        onClick={() => props.onNavigate('/more/account')}
        dataSet={{ testid: 'settings-account' }}
      />
      <MenuRow
        title={t`Billing`}
        caption={t`Plan and subscription`}
        leading={<CreditCardIcon />}
        iconTone="warning"
        href="/more/billing"
        disabled={!props.canViewBilling}
        onClick={() => props.onNavigate('/more/billing')}
        dataSet={{
          testid: Handles.settingsBilling,
          'billing-available': String(props.canViewBilling),
        }}
      />
    </MenuSection>
  );
}

function PreferencesSection(props: SettingsScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection title={t`Preferences`} description={t`On this device`}>
      <ThemePreferenceRow />
      <SoundPreferenceRows
        soundDataSet={{ testid: Handles.settingsSound }}
        switchDataSet={{ testid: Handles.soundEffectsSwitch }}
        volumeDataSet={{ testid: Handles.settingsVolume }}
        volumeControlDataSet={{ testid: Handles.settingsVolumeControl }}
      />
      <Show when={props.coach}>
        {(progress) => (
          <MenuRow
            title={t`Offline coach audio`}
            caption={
              progress().busy
                ? t`Checking recordings…`
                : progress().saved === progress().total
                  ? t`Ready offline. Tap to check again.`
                  : t`Connect and tap to retry missing recordings.`
            }
            value={t`${progress().saved} of ${progress().total}`}
            disabled={progress().busy}
            onClick={() => props.repairCoach?.()}
          />
        )}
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
        trailing={
          <ConnectionValue
            value={status(props.connectivity)}
            trailing={<ChevronRightIcon size="md" />}
          />
        }
        leading={<ActivityIcon />}
        iconTone="success"
        href="/more/troubleshooting"
        onClick={() => props.onNavigate('/more/troubleshooting')}
        dataSet={{ testid: Handles.settingsConnection }}
      />
      <MenuRow
        title={t`Work offline`}
        iconTone="info"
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
      ? t`1 piece of feedback is waiting to be sent`
      : t`${props.bugReportsWaiting} pieces of feedback are waiting to be sent`;
  return (
    <MenuSection
      title={t`Help and about`}
      description={t`Feedback and app version`}
    >
      <MenuRow
        title={t`Send feedback`}
        caption={
          props.bugReportsWaiting > 0
            ? waiting()
            : t`A bug, an idea, anything. A screenshot and debug info go with it`
        }
        leading={<FeedbackIcon />}
        iconTone="brand"
        onClick={props.onReportBug}
        dataSet={{ testid: Handles.settingsReportBug }}
      />
      <MenuRow
        title={t`About`}
        value={props.version}
        leading={<InfoIcon />}
        iconTone="info"
        href="/more/about"
        onClick={() => props.onNavigate('/more/about')}
        dataSet={{ testid: Handles.settingsAbout }}
      />
    </MenuSection>
  );
}

/** Presentational Settings screen organizing account, device appearance and sound preferences, connection, and help rows. */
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
