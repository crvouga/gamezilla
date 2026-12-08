import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Switch } from 'solid-js';
import { MonitorIcon, MoonIcon, SunIcon } from '../icons';
import { MenuRow } from '../menu-row/index';
import { SegmentedControl } from '../segmented-control/index';
import { useThemePreference } from '../theme-context/index';

export { ThemeCommands, useThemeMenuAction } from '../theme-commands/index';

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
