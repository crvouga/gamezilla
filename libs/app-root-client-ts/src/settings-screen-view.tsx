import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  SoundPreferenceRows,
  ThemePreferenceRow,
} from '@pkgs/design-system-client-ts/index';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  ActivityIcon,
  BugIcon,
  CreditCardIcon,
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
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { useConnectivityStatusLabel } from './connection-copy';

export type SettingsScreenViewProps = {
  readonly connectivity: StatusDotStatus;
  /** Whether the person chose to work offline. */
  readonly offline: boolean;
  /** Whether the Billing row is offered (a permission decision). */
  readonly canViewBilling: boolean;
  /** The app version, shown on the About row. */
  readonly version: string;
  /** Bug reports kept on this device until they can be sent. */
  readonly bugReportsWaiting: number;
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

function PreferencesSection(): JSX.Element {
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
      <PreferencesSection />
      <ConnectionSection {...props} />
      <HelpSection {...props} />
    </MenuScreen>
  );
}
