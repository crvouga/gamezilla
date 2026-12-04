import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type {
  ComboboxOption,
  ComboboxValue,
} from '@pkgs/ui-root-shared-ts/combobox-types';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { ComboboxChips } from '../combobox-chips/index';
import { IconButton } from '../icon-button/index';
import { ChevronDownIcon, XIcon } from '../icons';
import { ComboboxParts } from '../picker-parts';

/**
 * Field row for {@link Combobox}: selected chips (multi), the opener button
 * (`role="combobox"`, `aria-expanded`, `aria-controls`), and a clear
 * control for multi-select. Every interactive part is a sibling `<button>`.
 */
export function ComboboxLabel(props: { label: JSX.Element }): JSX.Element {
  return (
    <ComboboxParts.Label class="text textCaption mb-1 text-text-secondary">
      {props.label}
    </ComboboxParts.Label>
  );
}

export type ComboboxTriggerProps<T extends ComboboxValue> = {
  selected: ComboboxOption<T> | undefined;
  selectedOptions: readonly ComboboxOption<T>[];
  multiple: boolean;
  placeholder: LocalizedString;
  disabled: boolean;
  open: boolean;
  listboxId: string;
  /** Multi-select only: clear every value. */
  onClear: (() => void) | undefined;
  onRemove: (value: T) => void;
  'aria-label': string | undefined;
  dataSet: ComponentDataSet | undefined;
};

function SingleSummary<T extends ComboboxValue>(props: {
  selected: ComboboxOption<T> | undefined;
  placeholder: LocalizedString;
}): JSX.Element {
  return (
    <>
      <Show when={props.selected?.preview !== undefined}>
        <div class="box shrink-0">{props.selected?.preview}</div>
      </Show>
      <label
        class={[
          'text textBody line-clamp-1 flex-1 min-w-0',
          {
            'text-text': props.selected !== undefined,
            'text-text-secondary': props.selected === undefined,
          },
        ]}
      >
        {props.selected?.label ?? props.placeholder}
      </label>
    </>
  );
}

function MultipleSummary(props: {
  hasChips: boolean;
  placeholder: LocalizedString;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <label class="text textBody line-clamp-1 flex-1 min-w-0 text-text-secondary">
      {props.hasChips ? t`Add…` : props.placeholder}
    </label>
  );
}

function ClearButton(props: {
  disabled: boolean;
  onClear: (() => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <div class="box pr-1">
      <IconButton
        label={t`Clear`}
        size="sm"
        tooltip="none"
        disabled={props.disabled}
        onClick={() => props.onClear?.()}
        dataSet={{ component: 'ComboboxClear' }}
      >
        <XIcon size="sm" tone="secondary" />
      </IconButton>
    </div>
  );
}

function TriggerSummary<T extends ComboboxValue>(props: {
  multiple: boolean;
  hasChips: boolean;
  selected: ComboboxOption<T> | undefined;
  placeholder: LocalizedString;
}): JSX.Element {
  return (
    <Show
      when={props.multiple}
      fallback={
        <SingleSummary
          selected={props.selected}
          placeholder={props.placeholder}
        />
      }
    >
      <MultipleSummary
        hasChips={props.hasChips}
        placeholder={props.placeholder}
      />
    </Show>
  );
}

export function ComboboxTrigger<T extends ComboboxValue>(
  props: ComboboxTriggerProps<T>
): JSX.Element {
  const hasChips = (): boolean =>
    props.multiple && props.selectedOptions.length > 0;
  const showClear = (): boolean => props.onClear !== undefined && hasChips();
  return (
    <div
      class={[
        'input box flex-row items-center gap-2',
        { 'ps-2': hasChips(), 'opacity-disabled': props.disabled },
      ]}
      data-component="ComboboxField"
    >
      <Show when={hasChips()}>
        <ComboboxChips
          selected={props.selectedOptions}
          onRemove={props.onRemove}
          disabled={props.disabled}
        />
      </Show>
      <ComboboxParts.Trigger
        render={(part) => (
          <button
            {...part}
            role="combobox"
            aria-expanded={ariaBoolean(props.open)}
            tabindex={0}
            aria-controls={props.listboxId}
          />
        )}
        class="clickable clickableTint flex-1 min-w-0 min-h-ui-control-md flex-row items-center gap-3 px-4 py-2 rounded-control text-left"
        {...dataAttrs({ component: 'ComboboxTrigger', ...props.dataSet })}
        type="button"
        role="combobox"
        aria-expanded={ariaBoolean(props.open)}
        aria-controls={props.listboxId}
        aria-haspopup="listbox"
        aria-label={props['aria-label']}
        disabled={props.disabled}
      >
        <TriggerSummary
          multiple={props.multiple}
          hasChips={hasChips()}
          selected={props.selected}
          placeholder={props.placeholder}
        />
        <ChevronDownIcon size="md" />
      </ComboboxParts.Trigger>
      <Show when={showClear()}>
        <ClearButton disabled={props.disabled} onClear={props.onClear} />
      </Show>
    </div>
  );
}
