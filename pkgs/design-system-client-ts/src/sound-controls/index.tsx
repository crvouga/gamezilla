import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useOptionalSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { Volume2Icon, VolumeXIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import type { OverflowMenuAction } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { useRegisterCommands } from '@pkgs/ui-root-client-ts/register-command';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { ThemeCommands } from '@pkgs/ui-root-client-ts/theme-controls';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  Loading,
  Show,
} from 'solid-js';

const RangeControl = deferredComponent(
  () => import('@pkgs/ui-root-client-ts/range-control'),
  'RangeControl'
);

const PERCENT = 100;
const VOLUME_STEP = 10;

export type SoundPreferenceRowsProps = {
  /** Optional `data-*` attributes on the mute toggle row. */
  readonly soundDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the mute Switch control. */
  readonly switchDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the volume slider row. */
  readonly volumeDataSet?: ComponentDataSet | undefined;
  /** Optional `data-*` attributes on the volume RangeControl. */
  readonly volumeControlDataSet?: ComponentDataSet | undefined;
};

function useSoundsControlState() {
  const provided = useOptionalSoundsPreference();
  if (provided !== undefined) return provided;
  const [muted, setMuted] = createSignal(false);
  const [masterVolume, setMasterVolume] = createSignal(1);
  return { muted, masterVolume, setMuted, setMasterVolume };
}

/**
 * Encapsulated settings rows for toggling sound effects and adjusting volume
 * directly against `DesignSystemProvider` / `SoundsPreferenceProvider`.
 */
export function SoundPreferenceRows(
  props: SoundPreferenceRowsProps
): JSX.Element {
  const { t } = useLingui();
  const prefs = useSoundsControlState();
  const volume = () => Math.round(prefs.masterVolume() * PERCENT);
  const percent = (): string => t`${volume()} percent`;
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
                value={volume()}
                valueText={percent()}
                onInput={(next) => prefs.setMasterVolume(next / PERCENT)}
                dataSet={{
                  testid: 'settings-volume-control',
                  ...props.volumeControlDataSet,
                }}
              />
            </Loading>
          }
          dataSet={{ testid: 'settings-volume', ...props.volumeDataSet }}
        />
      </Show>
    </>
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
