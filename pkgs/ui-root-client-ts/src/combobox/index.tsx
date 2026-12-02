import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  ComboboxProps,
  ComboboxValue,
} from '@pkgs/ui-root-shared-ts/combobox-types';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Show } from 'solid-js';
import { ComboboxBody } from '../combobox-body/index';
import { ComboboxLabel, ComboboxTrigger } from '../combobox-trigger/index';
import { ComboboxParts, pickerItems } from '../picker-parts';
import { ResponsiveSurface } from '../responsive-surface/index';
import { useComboboxController } from '../use-combobox-controller';

function resolveSurfaceTitle(
  surfaceTitle: JSX.Element | undefined,
  label: JSX.Element | undefined,
  fallback: string
): JSX.Element {
  if (surfaceTitle !== undefined) return surfaceTitle;
  if (label !== undefined) return label;
  return fallback;
}

function accessibleName(
  override: string | undefined,
  label: JSX.Element | undefined
): string | undefined {
  if (override !== undefined) return override;
  return typeof label === 'string' ? label : undefined;
}

type ComboboxSurfaceProps<T extends ComboboxValue> = {
  combobox: ComboboxProps<T>;
  controller: ReturnType<typeof useComboboxController<T>>;
  listboxId: string;
  name: string | undefined;
};

function ComboboxSurface<T extends ComboboxValue>(
  props: ComboboxSurfaceProps<T>
): JSX.Element {
  const { t } = useLingui();
  return (
    <ResponsiveSurface
      visible={props.controller.open()}
      cues={{ open: 'picker-open' }}
      onClose={props.controller.handleClose}
      title={resolveSurfaceTitle(
        props.combobox.surfaceTitle,
        props.combobox.label,
        t`Choose`
      )}
      label={props.name}
      presentation="modal"
      scroll={false}
    >
      <ComboboxBody
        query={props.controller.query()}
        setQuery={props.controller.setQuery}
        searchPlaceholder={props.combobox.searchPlaceholder ?? t`Search…`}
        options={props.controller.filtered()}
        value={props.controller.singleValue()}
        values={props.controller.selectedSet()}
        highlightedIndex={props.controller.highlightedIndex()}
        listboxId={props.listboxId}
        listboxLabel={props.name}
        multiple={props.controller.multiple()}
        onPick={props.controller.handlePick}
        onDone={props.controller.handleClose}
        onSearchKeyDown={props.controller.onKey}
        searchDataSet={props.combobox.searchDataSet}
        doneDataSet={props.combobox.doneDataSet}
        renderOption={props.combobox.renderOption}
        loading={props.combobox.loading === true}
        error={props.combobox.error}
        emptyMessage={props.combobox.emptyMessage}
        viewport={props.combobox.listViewport}
      />
    </ResponsiveSurface>
  );
}

/**
 * `Combobox` -- trigger row that opens a {@link ResponsiveSurface} with a
 * searchable, filterable option list (single or multiple select).
 *
 * Always presents as a centered modal: comboboxes are often nested inside
 * another surface, and a stacked modal keeps focus / Escape ownership simple.
 * The surface uses `scroll={false}` so only the option list scrolls; header
 * and search stay pinned.
 */
export function Combobox<T extends ComboboxValue = string>(
  props: ComboboxProps<T>
): JSX.Element {
  const { t } = useLingui();
  const placeholderText = (): string => t`Select…`;
  const listboxId = `combobox-listbox-${createUniqueId()}`;
  const c = useComboboxController(props);
  const name = (): string | undefined =>
    accessibleName(props['aria-label'], props.label);
  return (
    <ComboboxParts.Root<T, boolean>
      items={pickerItems(props.options, props.loading === true)}
      {...(c.multiple()
        ? { multiple: true as const, value: [...c.multiValues()] }
        : { multiple: false as const, value: c.singleValue() })}
      disabled={props.disabled === true}
      query={c.query()}
      open={c.open()}
      onOpenChange={(next) => (next ? c.openSurface() : c.handleClose())}
      onValueChange={c.setSelection}
    >
      <div
        class="box"
        {...dataAttrs({ component: 'Combobox', ...props.dataSet })}
      >
        <Show when={props.label !== undefined}>
          <ComboboxLabel label={props.label} />
        </Show>
        <ComboboxTrigger
          selected={c.selectedSingle()}
          selectedOptions={c.selectedMulti()}
          multiple={c.multiple()}
          placeholder={props.placeholder ?? placeholderText()}
          disabled={props.disabled === true}
          open={c.open()}
          listboxId={listboxId}
          onClear={c.multiple() ? c.handleClear : undefined}
          onRemove={c.removeMultiValue}
          aria-label={name()}
          dataSet={props.triggerDataSet}
        />
        <ComboboxSurface<T>
          combobox={props}
          controller={c}
          listboxId={listboxId}
          name={name()}
        />
      </div>
    </ComboboxParts.Root>
  );
}
