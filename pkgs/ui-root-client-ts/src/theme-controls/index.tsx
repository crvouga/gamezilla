import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, Match, Switch } from 'solid-js';
import { MonitorIcon, MoonIcon, SunIcon } from '../icons';
import { MenuRow } from '../menu-row/index';
import type { OverflowMenuAction } from '../overflow-menu-button/index';
import { useRegisterCommands } from '../register-command';
import { SegmentedControl } from '../segmented-control/index';
import { useThemePreference } from '../theme-context/index';

export type ThemePreferenceRowProps = {
  /** Optional DOM `data-*` identifiers (`testid`, …). */
  readonly dataSet?: ComponentDataSet | undefined;
};

function AppearanceLeadingIcon(props: {
  readonly preference: 'dark' | 'light' | 'system';
}): JSX.Element {
  return (
    <Switch fallback={<MoonIcon />}>
      <Match when={props.preference === 'system'}>
        <MonitorIcon />
      </Match>
      <Match when={props.preference === 'light'}>
        <SunIcon />
      </Match>
    </Switch>
  );
}

/**
 * `ThemePreferenceRow` -- encapsulated settings row for switching between
 * System, Light and Dark appearance directly against `ThemeProvider`.
 */
export function ThemePreferenceRow(
  props: ThemePreferenceRowProps
): JSX.Element {
  const { t } = useLingui();
  const { preference, setPreference } = useThemePreference();
  const labelFor = (): string => {
    const current = preference();
    if (current === 'light') return t`Light`;
    if (current === 'dark') return t`Dark`;
    return t`System`;
  };
  const segments = createMemo(
    () =>
      [
        { key: 'system', label: t`System` },
        { key: 'light', label: t`Light` },
        { key: 'dark', label: t`Dark` },
      ] as const
  );
  const controlTestId = (): string =>
    props.dataSet?.['testid'] !== undefined
      ? `${props.dataSet['testid']}-control`
      : 'settings-appearance-control';
  return (
    <MenuRow
      title={t`Appearance`}
      value={labelFor()}
      leading={<AppearanceLeadingIcon preference={preference()} />}
      caption={
        <SegmentedControl
          aria-label={t`Appearance`}
          segments={segments()}
          selected={preference()}
          onSelect={setPreference}
          dataSet={{ testid: controlTestId() }}
        />
      }
      dataSet={{ testid: 'settings-appearance', ...props.dataSet }}
    />
  );
}

/**
 * `useThemeMenuAction` -- encapsulated overflow-menu action that toggles
 * between light and dark appearance inside `ThemeProvider`.
 */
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
