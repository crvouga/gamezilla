import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  ComboboxProps,
  ComboboxValue,
} from '@pkgs/ui-root-shared-ts/combobox-types';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Show, untrack } from 'solid-js';
import { ComboboxBody } from '../combobox-body/index';
import { ComboboxLabel, ComboboxTrigger } from '../combobox-trigger/index';
import { ComboboxParts, pickerItems } from '../picker-parts';
import { ResponsiveSurface } from '../responsive-surface/index';
import type { ComboboxController } from '../use-combobox-controller';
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

function ComboboxSurface<T extends ComboboxValue>(props: {
  c: ComboboxController<T>;
  source: ComboboxProps<T>;
  listboxId: string;
  name: string | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const c = untrack(() => props.c);
  return (
    <ResponsiveSurface
      visible={c.open()}
      onClose={c.handleClose}
      title={resolveSurfaceTitle(
        props.source.surfaceTitle,
        props.source.label,
        t`Choose`
      )}
      label={props.name}
      presentation="modal"
      scroll={false}
    >
      <ComboboxBody
        query={c.query()}
        setQuery={c.setQuery}
        searchPlaceholder={props.source.searchPlaceholder ?? t`Search…`}
        options={c.filtered()}
        value={c.singleValue()}
        values={c.selectedSet()}
        highlightedIndex={c.highlightedIndex()}
        listboxId={props.listboxId}
        listboxLabel={props.name}
        multiple={c.multiple()}
        onPick={c.handlePick}
        onDone={c.handleClose}
        onSearchKeyDown={c.onKey}
        searchDataSet={props.source.searchDataSet}
        doneDataSet={props.source.doneDataSet}
        renderOption={props.source.renderOption}
        loading={props.source.loading === true}
        error={props.source.error}
        emptyMessage={props.source.emptyMessage}
        viewport={props.source.listViewport}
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
          placeholder={props.placeholder ?? t`Select…`}
          disabled={props.disabled === true}
          open={c.open()}
          listboxId={listboxId}
          onClear={c.multiple() ? c.handleClear : undefined}
          onRemove={c.removeMultiValue}
          aria-label={name()}
          dataSet={props.triggerDataSet}
        />
        <ComboboxSurface
          c={c}
          source={props}
          listboxId={listboxId}
          name={name()}
        />
      </div>
    </ComboboxParts.Root>
  );
}
