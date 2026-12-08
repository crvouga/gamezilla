import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo } from 'solid-js';
import { MonitorIcon, MoonIcon, SunIcon } from '../icons';
import type { OverflowMenuAction } from '../overflow-menu-button/index';
import { useRegisterCommands } from '../register-command';
import { useThemePreference } from '../theme-context/index';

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
