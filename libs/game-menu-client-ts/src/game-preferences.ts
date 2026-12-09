import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import {
  booleanKvCodec,
  enumKvCodec,
} from '@pkgs/kv-root-shared-ts/kv-state-codec';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

const KEBAB = /^[a-z][a-z0-9]+(?:-[a-z0-9]+)*$/;
export const VALUE_ATTR = asKeyword('ui.prefs/value');
const MAX_NAME_LENGTH = 64;
const MIN_CHOICES = 2;
const MAX_CHOICES = 4;

type PreferenceCopy = {
  readonly title: () => string;
  readonly caption?: (() => string) | undefined;
};

export type ChoiceOption<Key extends string> = {
  readonly key: Key;
  readonly label: () => string;
};

type Declared = {
  readonly gameId: string;
  readonly name: string;
  readonly storageKey: Keyword;
};

export type TogglePreference = Declared &
  PreferenceCopy & {
    readonly kind: 'toggle';
    readonly default: boolean;
    readonly use: () => Accessor<boolean>;
  };

export type ChoicePreference<Key extends string> = Declared &
  PreferenceCopy & {
    readonly kind: 'choice';
    readonly default: Key;
    readonly options: readonly ChoiceOption<Key>[];
    readonly use: () => Accessor<Key>;
  };

export type GamePreference = TogglePreference | ChoicePreference<string>;

export type GamePreferencesTarget = {
  readonly kind: 'preferences';
  readonly subtitle?: (() => JSX.Element) | undefined;
  readonly preferences: readonly GamePreference[];
};

export type GamePreferenceBinder = {
  readonly toggle: (
    name: string,
    spec: PreferenceCopy & { readonly default: boolean }
  ) => TogglePreference;
  readonly choice: <const Key extends string>(
    name: string,
    spec: PreferenceCopy & {
      readonly default: NoInfer<Key>;
      readonly options: readonly ChoiceOption<Key>[];
    }
  ) => ChoicePreference<Key>;
};

function declared(gameId: string, name: string): Declared {
  const storageName = `game-${gameId}-${name}`;
  if (!KEBAB.test(gameId))
    throw new Error(`${gameId}: a game id is a lowercase kebab-case slug`);
  if (!KEBAB.test(name))
    throw new Error(
      `${gameId}: preference "${name}" needs a lowercase kebab-case name`
    );
  if (storageName.length > MAX_NAME_LENGTH)
    throw new Error(
      `${gameId}: preference "${name}" has a name too long to keep on a device: shorten it`
    );
  return { gameId, name, storageKey: asKeyword(`ui.prefs/${storageName}`) };
}

function assertChoices(
  where: string,
  fallback: string,
  keys: readonly string[]
): void {
  if (keys.length < MIN_CHOICES || keys.length > MAX_CHOICES)
    throw new Error(
      `${where} offers ${String(keys.length)} options: a choice offers ${String(MIN_CHOICES)} to ${String(MAX_CHOICES)} — use a toggle for two states of one thing`
    );
  if (new Set(keys).size !== keys.length)
    throw new Error(`${where} names two of its options the same`);
  if (!keys.includes(fallback))
    throw new Error(
      `${where} defaults to "${fallback}", which is not an option`
    );
  if (keys.some((key) => !KEBAB.test(key)))
    throw new Error(`${where} needs lowercase kebab-case option keys`);
}

export function gamePreferences(gameId: string): GamePreferenceBinder {
  return {
    toggle: (name, spec) => {
      const base = declared(gameId, name);
      return {
        ...base,
        title: spec.title,
        caption: spec.caption,
        default: spec.default,
        kind: 'toggle',
        use: () => {
          const [value] = createKvState<boolean>({
            key: base.storageKey,
            default: spec.default,
            codec: booleanKvCodec(VALUE_ATTR),
          });
          return value;
        },
      };
    },
    choice: (name, spec) => {
      const base = declared(gameId, name);
      const keys = spec.options.map((option) => option.key);
      assertChoices(`${gameId}: preference "${name}"`, spec.default, keys);
      return {
        ...base,
        title: spec.title,
        caption: spec.caption,
        default: spec.default,
        options: spec.options,
        kind: 'choice',
        use: () => {
          const [value] = createKvState({
            key: base.storageKey,
            default: spec.default,
            codec: enumKvCodec(VALUE_ATTR, keys),
          });
          return value;
        },
      };
    },
  };
}

export function preferencesGroup(
  preferences: readonly GamePreference[],
  subtitle?: () => JSX.Element
): GamePreferencesTarget {
  return { kind: 'preferences', subtitle, preferences };
}

export function usePreferenceState(
  preference: GamePreference
): readonly [Accessor<boolean | string>, (next: boolean | string) => void] {
  if (preference.kind === 'toggle') {
    const [value, setValue] = createKvState<boolean>({
      key: preference.storageKey,
      default: preference.default,
      codec: booleanKvCodec(VALUE_ATTR),
    });
    return [value, (next) => setValue(next === true)];
  }
  const keys = preference.options.map((option) => option.key);
  const [value, setValue] = createKvState<string>({
    key: preference.storageKey,
    default: preference.default,
    codec: enumKvCodec(VALUE_ATTR, keys),
  });
  return [
    value,
    (next) => {
      if (typeof next === 'string') setValue(next);
    },
  ];
}
