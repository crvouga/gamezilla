import { GameOptionField } from '@pkgs/game-ui-client-ts/game-option-field';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { GameOptionGroup } from '@pkgs/turn-game-shared-ts/game-frame';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, For, Match, Switch } from 'solid-js';

export type GameFrameOptionsProps = {
  readonly options: readonly GameOptionGroup[];
  readonly position: string;
  readonly editable: boolean;
  /** Applies a configuration choice; rejects when it is refused. */
  readonly apply: (choice: string) => Promise<void>;
};

export function frameOptionTestId(id: string): string {
  return `game-session-option-${id}`;
}

const MAX_SENDS_PER_DRAIN = 10_000;

function useOptionDraft<T>(
  read: Accessor<T>,
  apply: (value: T) => Promise<void>
): { value: Accessor<T>; change: (value: T) => void } {
  const [draft, setDraft] = createSignal<{ value: T } | null>(null);
  let latest: { value: T } | null = null;
  const show = (next: { value: T } | null): void => {
    latest = next;
    setDraft(next);
  };
  let sending = false;
  const send = async (): Promise<void> => {
    if (sending) return;
    sending = true;
    let sent: { value: T } | null = null;
    try {
      for (let attempt = 0; attempt < MAX_SENDS_PER_DRAIN; attempt++) {
        const next = latest;
        if (next === null || next === sent) break;
        sent = next;
        await apply(next.value);
      }
    } finally {
      sending = false;
      show(null);
    }
  };
  return {
    value: () => draft()?.value ?? read(),
    change: (value) => {
      if (value === (latest?.value ?? read())) return;
      show({ value });
      send().catch(() => show(null));
    },
  };
}

type OptionProps<K extends GameOptionGroup['kind']> = Omit<
  GameFrameOptionsProps,
  'options'
> & { readonly option: Extract<GameOptionGroup, { kind: K }> };

function ChoiceOption(props: OptionProps<'choice'>): JSX.Element {
  const id = (): string => frameOptionTestId(props.option.id);
  const draft = useOptionDraft(
    () => props.option.read(props.position),
    (value: string) => props.apply(props.option.encode(value))
  );
  return (
    <GameOptionField
      kind="choice"
      label={props.option.label()}
      readOnly={!props.editable}
      testId={id()}
      value={draft.value()}
      onChange={draft.change}
      options={props.option.options.map((choice) => ({
        value: choice.value,
        label: choice.label(),
        testId: `${id()}-${choice.value}`,
      }))}
    />
  );
}

function CountOption(props: OptionProps<'count'>): JSX.Element {
  const id = (): string => frameOptionTestId(props.option.id);
  const draft = useOptionDraft(
    () => props.option.read(props.position),
    (value: number) => props.apply(props.option.encode(value))
  );
  const min = (): number => props.option.min;
  const max = (): number => props.option.max;
  return (
    <GameOptionField
      kind="count"
      label={props.option.label()}
      readOnly={!props.editable}
      testId={id()}
      value={draft.value()}
      min={min()}
      max={max()}
      onChange={draft.change}
      message={{
        text: (
          <Text variant="inherit" testId={`${id()}-range`}>
            <Trans>
              Choose from {min()} to {max()}.
            </Trans>
          </Text>
        ),
      }}
    />
  );
}

export function GameFrameOptions(props: GameFrameOptionsProps): JSX.Element {
  return (
    <For each={props.options}>
      {(option) => (
        <Switch>
          <Match when={option.kind === 'choice' ? option : undefined}>
            {(choice) => (
              <ChoiceOption
                option={choice()}
                position={props.position}
                editable={props.editable}
                apply={props.apply}
              />
            )}
          </Match>
          <Match when={option.kind === 'count' ? option : undefined}>
            {(count) => (
              <CountOption
                option={count()}
                position={props.position}
                editable={props.editable}
                apply={props.apply}
              />
            )}
          </Match>
        </Switch>
      )}
    </For>
  );
}
