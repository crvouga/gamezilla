import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  ActivityIcon,
  BugIcon,
  ChevronRightIcon,
  CreditCardIcon,
  InfoIcon,
  UserIcon,
  Volume2Icon,
  VolumeXIcon,
  WifiIcon,
  WifiOffIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { RangeControl } from '@pkgs/ui-root-client-ts/range-control';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { ThemePreferenceRow } from '@pkgs/ui-root-client-ts/theme-controls';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { useConnectivityStatusLabel } from './connection-copy';
import { ConnectionValue } from './connection-value';

export type SettingsScreenViewProps = {
  readonly muted: boolean;
  readonly onMutedChange: (muted: boolean) => void;
  readonly musicMuted?: boolean | undefined;
  readonly onMusicMutedChange?: ((muted: boolean) => void) | undefined;
  readonly volume: number;
  readonly onVolumeChange: (percent: number) => void;
  readonly connectivity: StatusDotStatus;
  readonly offline: boolean;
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
        href="/more/account"
        onClick={() => props.onNavigate('/more/account')}
        dataSet={{ testid: 'settings-account' }}
      />
      <MenuRow
        title={t`Billing`}
        caption={t`Plan and subscription`}
        leading={<CreditCardIcon />}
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
        <Show when={props.onMusicMutedChange !== undefined}>
          <MenuRow
            title={t`Game music`}
            caption={t`Ambient soundtrack during play`}
            leading={
              <Show when={props.musicMuted === true} fallback={<Volume2Icon />}>
                <VolumeXIcon />
              </Show>
            }
            trailing={
              <Switch
                value={props.musicMuted !== true}
                onValueChange={(on) => props.onMusicMutedChange?.(!on)}
                aria-label={t`Game music`}
                dataSet={{ testid: 'settings-music-switch' }}
              />
            }
            dataSet={{ testid: 'settings-music' }}
          />
        </Show>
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
        trailing={
          <ConnectionValue
            value={status(props.connectivity)}
            trailing={<ChevronRightIcon size="md" />}
          />
        }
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
