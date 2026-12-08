import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useOptionalSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import {
  MonitorIcon,
  MoonIcon,
  SunIcon,
  Volume2Icon,
  VolumeXIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { OverflowMenuAction } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { useRegisterCommands } from '@pkgs/ui-root-client-ts/register-command';
import { useThemePreference } from '@pkgs/ui-root-client-ts/theme-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal } from 'solid-js';

export function useThemeMenuAction(
  dataSet?: ComponentDataSet
): Accessor<OverflowMenuAction> {
  const { t } = useLingui();
  const { colorScheme, setPreference } = useThemePreference();
  return createMemo(() => {
    const isLight = colorScheme() === 'light';
    return {
      id: 'theme',
      label: isLight ? t`Switch to dark mode` : t`Switch to light mode`,
      icon: isLight ? MoonIcon : SunIcon,
      onClick: () => setPreference(isLight ? 'dark' : 'light'),
      dataSet: { testid: 'global-menu-theme', ...dataSet },
    };
  });
}

/**
 * `ThemeCommands` -- registers appearance commands with the command palette
 * while keeping theme choices encapsulated in the design system.
 */
export function ThemeCommands(): JSX.Element {
  const { t } = useLingui();
  const { preference, setPreference } = useThemePreference();
  useRegisterCommands(() => [
    {
      id: 'theme-light',
      title: t`Use light mode`,
      category: t`Preferences`,
      icon: SunIcon,
      keywords: [t`theme`, t`appearance`, t`light`, t`bright`, t`day`],
      visible: preference() !== 'light',
      run: () => setPreference('light'),
    },
    {
      id: 'theme-dark',
      title: t`Use dark mode`,
      category: t`Preferences`,
      icon: MoonIcon,
      keywords: [t`theme`, t`appearance`, t`dark`, t`night`],
      visible: preference() !== 'dark',
      run: () => setPreference('dark'),
    },
    {
      id: 'theme-system',
      title: t`Match system appearance`,
      category: t`Preferences`,
      icon: MonitorIcon,
      keywords: [t`theme`, t`appearance`, t`system`, t`auto`],
      visible: preference() !== 'system',
      run: () => setPreference('system'),
    },
  ]);
  return null;
}

function useSoundsCommandState() {
  const provided = useOptionalSoundsPreference();
  if (provided !== undefined) return provided;
  const [muted, setMuted] = createSignal(false);
  return { muted, setMuted };
}

export function useSoundMenuAction(
  dataSet?: ComponentDataSet
): Accessor<OverflowMenuAction> {
  const { t } = useLingui();
  const prefs = useSoundsCommandState();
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
  const prefs = useSoundsCommandState();
  useRegisterCommands(() => [
    {
      id: 'toggle-sound-effects',
      title: prefs.muted() ? t`Unmute sound effects` : t`Mute sound effects`,
      category: t`Preferences`,
      run: () => {
        prefs.setMuted(!prefs.muted());
      },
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
