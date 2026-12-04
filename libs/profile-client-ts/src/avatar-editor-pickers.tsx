import type { StyleKey } from '@libs/profile-shared-ts/dicebear-styles';
import {
  isStyleKey,
  STYLE_KEYS,
  styleLabel,
} from '@libs/profile-shared-ts/dicebear-styles';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Combobox } from '@pkgs/ui-root-client-ts/combobox';
import { ShuffleIcon } from '@pkgs/ui-root-client-ts/icons';
import { MultiSelectSwatchGrid } from '@pkgs/ui-root-client-ts/multi-select-swatch-grid';
import { PickerSection } from '@pkgs/ui-root-client-ts/picker-section';
import type { ComboboxOption } from '@pkgs/ui-root-shared-ts/combobox-types';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import type { AvatarColorField, AvatarEnumField } from './avatar-editor-fields';
import { avatarStyle } from './avatar-style';
import { buildThumbnailEnumOptions, humanizeOptionKey } from './option-helpers';
import { ProfileDiceBearAvatar } from './public-profile-dicebear-avatar';

const PREVIEW_SIZE = 'sm';
const RANDOM = '__random__' as const;

function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  );
}

export function BackgroundColorPicker(props: {
  field: AvatarColorField;
  options: Record<string, unknown>;
  onOptionsChange: (options: Record<string, unknown>) => void;
}): JSX.Element {
  const current = (): string[] => {
    const value = props.options[props.field.key];
    return isStringList(value) ? value : props.field.default;
  };
  const palette = (): string[] => [
    ...new Set([...props.field.default, ...current()]),
  ];
  return (
    <PickerSection label={humanizeOptionKey(props.field.key)}>
      <MultiSelectSwatchGrid
        label={null}
        palette={palette()}
        defaultPalette={props.field.default}
        value={current()}
        allowTransparent
        allowCustomEntry={false}
        onChange={(next) => {
          const key = props.field.key;
          const latest = next.at(-1);
          props.onOptionsChange({
            ...props.options,
            [key]: next.length <= 1 || latest === undefined ? next : [latest],
          });
        }}
      />
    </PickerSection>
  );
}

export function StyleCombobox(props: {
  styleKey: StyleKey;
  seed: string;
  seedFallback: string;
  onChange: (key: StyleKey) => void;
}): JSX.Element {
  const { t } = useLingui();
  const options = createMemo((): ComboboxOption<StyleKey>[] =>
    STYLE_KEYS.map((key) => {
      const option: ComboboxOption<StyleKey> = {
        value: key,
        label: styleLabel(key),
        searchText: styleLabel(key),
        dataSet: { testid: Handles.profileAvatarStyleOption(key) },
        preview: (
          <ProfileDiceBearAvatar
            config={{ style: key, seed: props.seed, options: {} }}
            fallbackSeed={props.seedFallback}
            size={PREVIEW_SIZE}
          />
        ),
      };
      return option;
    })
  );

  return (
    <Combobox
      label={<Trans>Style</Trans>}
      aria-label={t`Style`}
      options={options()}
      value={props.styleKey}
      onValueChange={(key) => {
        if (isStyleKey(key)) props.onChange(key);
      }}
      placeholder={t`Select style…`}
      searchPlaceholder={t`Search styles…`}
      emptyMessage={t`No matching styles`}
      surfaceTitle={<Trans>Style</Trans>}
      triggerDataSet={{ testid: Handles.profileAvatarStyle }}
      searchDataSet={{ testid: Handles.profileAvatarStyleSearch }}
    />
  );
}

type TraitComboboxProps = {
  field: AvatarEnumField;
  styleKey: StyleKey;
  seed: string;
  options: Record<string, unknown>;
  selectedVariant: string | null;
  seedFallback: string;
  triggerTestId: string | null;
  onSelect: (variant: string | null) => void;
};

function traitThumbnailOptions(
  props: TraitComboboxProps,
  variant: string
): Record<string, unknown> {
  const style = avatarStyle(props.styleKey);
  return style === undefined
    ? props.options
    : buildThumbnailEnumOptions(style, props.field.key, variant, props.options);
}

function traitVariantOption(
  props: TraitComboboxProps,
  variant: string
): ComboboxOption<string> {
  return {
    value: variant,
    label: variant.replace(/^variant/i, ''),
    searchText: variant,
    preview: (
      <ProfileDiceBearAvatar
        config={{
          style: props.styleKey,
          seed: props.seed,
          options: traitThumbnailOptions(props, variant),
        }}
        fallbackSeed={props.seedFallback}
        size={PREVIEW_SIZE}
      />
    ),
  };
}

function traitComboboxOptions(
  props: TraitComboboxProps,
  randomLabel: string
): ComboboxOption<string>[] {
  const random: ComboboxOption<string> = {
    value: RANDOM,
    label: randomLabel,
    searchText: randomLabel,
    preview: <Avatar size={PREVIEW_SIZE} icon={ShuffleIcon} ring={false} />,
  };
  return [
    random,
    ...props.field.values.map((variant) => traitVariantOption(props, variant)),
  ];
}

export function TraitCombobox(props: TraitComboboxProps): JSX.Element {
  const { t } = useLingui();
  const comboboxOptions = createMemo(() =>
    traitComboboxOptions(props, t`Random`)
  );

  return (
    <Combobox
      label={humanizeOptionKey(props.field.key)}
      options={comboboxOptions()}
      value={props.selectedVariant ?? RANDOM}
      onValueChange={(value) => {
        props.onSelect(value === RANDOM ? null : value);
      }}
      placeholder={t`Select…`}
      searchPlaceholder={t`Search…`}
      emptyMessage={t`No matching options`}
      surfaceTitle={humanizeOptionKey(props.field.key)}
      triggerDataSet={
        props.triggerTestId !== null
          ? { testid: props.triggerTestId }
          : undefined
      }
    />
  );
}
