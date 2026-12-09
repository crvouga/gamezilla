import { SoundPreferenceRows } from '@pkgs/design-system-client-ts/sound-controls';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { P } from '@pkgs/ui-root-client-ts/text';
import { ThemePreferenceRow } from '@pkgs/ui-root-client-ts/theme-controls';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show, untrack } from 'solid-js';
import {
  type ChoicePreference,
  type GamePreference,
  type TogglePreference,
  usePreferenceState,
} from './game-preferences';
import { type GameSettingsPlace, gameSettingsHandle } from './game-settings';

type RowProps<Preference extends GamePreference> = {
  readonly preference: Preference;
  readonly testId: string;
};

function ToggleRow(props: RowProps<TogglePreference>): JSX.Element {
  const [value, setValue] = untrack(() => usePreferenceState(props.preference));
  return (
    <MenuRow
      title={props.preference.title()}
      caption={props.preference.caption?.()}
      trailing={
        <Switch
          value={value() === true}
          onValueChange={setValue}
          aria-label={props.preference.title()}
          dataSet={{ testid: `${props.testId}-switch` }}
        />
      }
      dataSet={{ testid: props.testId }}
    />
  );
}

function ChoiceRow(props: RowProps<ChoicePreference<string>>): JSX.Element {
  const [value, setValue] = untrack(() => usePreferenceState(props.preference));
  const segments = createMemo(() =>
    props.preference.options.map((option) => ({
      key: option.key,
      label: option.label(),
    }))
  );
  const shown = (): string =>
    segments().find((segment) => segment.key === value())?.label ?? '';
  return (
    <MenuRow
      title={props.preference.title()}
      value={shown()}
      caption={
        <StackVertical gap="sm">
          <Show when={props.preference.caption}>
            {(caption) => <P variant="caption">{caption()()}</P>}
          </Show>
          <SegmentedControl
            aria-label={props.preference.title()}
            segments={segments()}
            selected={String(value())}
            onSelect={setValue}
            dataSet={{ testid: `${props.testId}-control` }}
          />
        </StackVertical>
      }
      dataSet={{ testid: props.testId }}
    />
  );
}

function toggleOf(preference: GamePreference): TogglePreference | undefined {
  return preference.kind === 'toggle' ? preference : undefined;
}

function choiceOf(
  preference: GamePreference
): ChoicePreference<string> | undefined {
  return preference.kind === 'choice' ? preference : undefined;
}

export function GamePreferenceRows(props: {
  readonly gameId: string;
  readonly place: GameSettingsPlace;
  readonly preferences: readonly GamePreference[];
}): JSX.Element {
  return (
    <For each={props.preferences}>
      {(preference) => (
        <>
          <Show when={toggleOf(preference)} keyed>
            {(toggle) => (
              <ToggleRow
                preference={toggle}
                testId={gameSettingsHandle(
                  props.gameId,
                  props.place,
                  toggle.name
                )}
              />
            )}
          </Show>
          <Show when={choiceOf(preference)} keyed>
            {(choice) => (
              <ChoiceRow
                preference={choice}
                testId={gameSettingsHandle(
                  props.gameId,
                  props.place,
                  choice.name
                )}
              />
            )}
          </Show>
        </>
      )}
    </For>
  );
}

export function GameDeviceRows(): JSX.Element {
  return (
    <>
      <ThemePreferenceRow />
      <SoundPreferenceRows />
    </>
  );
}
