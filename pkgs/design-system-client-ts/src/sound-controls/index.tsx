import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useOptionalSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Volume2Icon, VolumeXIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import type { OverflowMenuAction } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { RangeControl } from '@pkgs/ui-root-client-ts/range-control';
import { useRegisterCommands } from '@pkgs/ui-root-client-ts/register-command';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { ThemeCommands } from '@pkgs/ui-root-client-ts/theme-controls';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal, Show } from 'solid-js';

const PERCENT = 100;
const VOLUME_STEP = 10;

export type SoundPreferenceRowsProps = {
  /** Optional `data-*` attributes on the mute toggle row. */
  readonly soundDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the mute Switch control. */
  readonly switchDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the Game music toggle row. */
  readonly musicDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the Game music Switch control. */
  readonly musicSwitchDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the volume slider row. */
  readonly volumeDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the volume RangeControl. */
  readonly volumeControlDataSet?: ComponentDataSet | undefined;
};

function useSoundsControlState() {
  const provided = useOptionalSoundsPreference();
  if (provided !== undefined) return provided;
  const [muted, setMuted] = createSignal(false);
  const [musicMuted, setMusicMuted] = createSignal(false);
  const [masterVolume, setMasterVolume] = createSignal(1);
  return {
    muted,
    musicMuted,
    masterVolume,
    setMuted,
    setMusicMuted,
    setMasterVolume,
  };
}

function GameMusicRow(props: {
  readonly prefs: ReturnType<typeof useSoundsControlState>;
  readonly rowProps: SoundPreferenceRowsProps;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuRow
      title={t`Game music`}
      caption={t`Ambient soundtrack during play`}
      leading={
        <Show when={props.prefs.musicMuted()} fallback={<Volume2Icon />}>
          <VolumeXIcon />
        </Show>
      }
      trailing={
        <Switch
          value={!props.prefs.musicMuted()}
          onValueChange={(on) => props.prefs.setMusicMuted(!on)}
          aria-label={t`Game music`}
          dataSet={{
            testid: 'settings-music-switch',
            ...props.rowProps.musicSwitchDataSet,
          }}
        />
      }
      dataSet={{ testid: 'settings-music', ...props.rowProps.musicDataSet }}
    />
  );
}

function VolumeRow(props: {
  readonly prefs: ReturnType<typeof useSoundsControlState>;
  readonly rowProps: SoundPreferenceRowsProps;
}): JSX.Element {
  const { t } = useLingui();
  const volume = () => Math.round(props.prefs.masterVolume() * PERCENT);
  const percent = (): string => t`${volume()} percent`;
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
          value={volume()}
          valueText={percent()}
          onInput={(next) => props.prefs.setMasterVolume(next / PERCENT)}
          dataSet={{
            testid: 'settings-volume-control',
            ...props.rowProps.volumeControlDataSet,
          }}
        />
      }
      dataSet={{ testid: 'settings-volume', ...props.rowProps.volumeDataSet }}
    />
  );
}

/**
 * Encapsulated settings rows for toggling sound effects, game music, and
 * volume directly against `DesignSystemProvider` / `SoundsPreferenceProvider`.
 */
export function SoundPreferenceRows(
  props: SoundPreferenceRowsProps
): JSX.Element {
  const { t } = useLingui();
  const prefs = useSoundsControlState();
  return (
    <>
      <MenuRow
        title={t`Sound effects`}
        leading={
          <Show when={prefs.muted()} fallback={<Volume2Icon />}>
            <VolumeXIcon />
          </Show>
        }
        trailing={
          <Switch
            value={!prefs.muted()}
            onValueChange={(on) => prefs.setMuted(!on)}
            aria-label={t`Sound effects`}
            dataSet={{ testid: 'sound-effects-switch', ...props.switchDataSet }}
          />
        }
        dataSet={{ testid: 'settings-sound', ...props.soundDataSet }}
      />
      <Show when={!prefs.muted()}>
        <GameMusicRow prefs={prefs} rowProps={props} />
        <VolumeRow prefs={prefs} rowProps={props} />
      </Show>
    </>
  );
}

export type MusicToggleButtonProps = {
  /** Base test identifier; emits `${testId}-music-toggle`. */
  readonly testId: string;
};

/**
 * Compact ghost button for muting or restoring ambient game music while app
 * sound effects remain unmuted.
 */
export function MusicToggleButton(props: MusicToggleButtonProps): JSX.Element {
  const { t } = useLingui();
  const prefs = useOptionalSoundsPreference();
  const active = () =>
    prefs !== undefined && !prefs.muted() ? prefs : undefined;
  return (
    <Show when={active()}>
      {(sound) => {
        const musicOff = () => sound().musicMuted();
        return (
          <Button
            title={musicOff() ? t`Music off` : t`Music`}
            intent="neutral"
            variant="ghost"
            size="sm"
            icon={musicOff() ? VolumeXIcon : Volume2Icon}
            onClick={() => sound().setMusicMuted((prev) => !prev)}
            dataSet={{ testid: `${props.testId}-music-toggle` }}
          />
        );
      }}
    </Show>
  );
}

export function useSoundMenuAction(
  dataSet?: ComponentDataSet
): Accessor<OverflowMenuAction> {
  const { t } = useLingui();
  const prefs = useSoundsControlState();
  return createMemo(() => {
    const muted = prefs.muted();
    return {
      id: 'sound',
      label: muted ? t`Unmute sound effects` : t`Mute sound effects`,
      icon: muted ? VolumeXIcon : Volume2Icon,
      onClick: () => prefs.setMuted(!muted),
      dataSet: { testid: 'global-menu-sound', ...dataSet },
    };
  });
}

/**
 * Registers sound mute and unmute commands with the command palette
 * while keeping sound state encapsulated inside the design system.
 */
export function SoundCommands(): JSX.Element {
  const { t } = useLingui();
  const prefs = useSoundsControlState();
  useRegisterCommands(() => [
    {
      id: 'toggle-sound-effects',
      title: prefs.muted() ? t`Unmute sound effects` : t`Mute sound effects`,
      category: t`Preferences`,
      run: () => prefs.setMuted(!prefs.muted()),
    },
  ]);
  return null;
}

/**
 * Registers theme and sound preference commands with the command palette.
 */
export function DesignSystemCommands(): JSX.Element {
  return (
    <>
      <ThemeCommands />
      <SoundCommands />
    </>
  );
}
