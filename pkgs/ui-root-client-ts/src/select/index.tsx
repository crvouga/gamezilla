import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { filterSelectOptions } from '@pkgs/ui-root-shared-ts/select-logic';
import type {
  SelectOption,
  SelectProps,
  SelectValue,
} from '@pkgs/ui-root-shared-ts/select-types';
import type { JSX } from '@solidjs/web';
import {
  createMemo,
  createSignal,
  createUniqueId,
  onSettled,
  Show,
} from 'solid-js';
import { SearchIcon } from '../icons';
import { LoadingState } from '../loading-state/index';
import { Notice } from '../notice/index';
import { pickerItems, SelectParts } from '../picker-parts';
import { Popover } from '../popover/index';
import { ResponsiveSurface } from '../responsive-surface/index';
import { SelectOptions } from '../select-options/index';
import { SelectLabel, SelectTrigger } from '../select-trigger/index';
import { TextInput } from '../text-input/index';
import { useUiCue } from '../theme-context/index';

function resolveTitle(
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

type SelectBodyProps<T extends SelectValue> = SelectProps<T> & {
  onPick: (next: T) => void;
  listboxId: string;
  listboxLabel: string | undefined;
};

function SelectSearch(props: {
  query: string;
  onQuery: (next: string) => void;
  label: LocalizedString;
  listboxId: string;
}): JSX.Element {
  let input: HTMLInputElement | undefined;
  onSettled(() => {
    input?.focus();
  });
  return (
    <TextInput
      ref={(el) => {
        input = el;
      }}
      type="search"
      value={props.query}
      onChangeText={(next) => props.onQuery(next)}
      placeholder={props.label}
      aria-label={props.label}
      aria-controls={props.listboxId}
      autocorrect="off"
      autocapitalize="none"
      startAdornment={<SearchIcon size="md" />}
      dataSet={{ component: 'SelectSearch' }}
    />
  );
}

function SelectSurfaceBody<T extends SelectValue>(
  props: SelectBodyProps<T>
): JSX.Element {
  const { t } = useLingui();
  const [query, setQuery] = createSignal('');
  const searchable = (): boolean => props.searchable === true;
  const visibleOptions = createMemo((): readonly SelectOption<T>[] =>
    searchable() ? filterSelectOptions(props.options, query()) : props.options
  );
  const hasError = (): boolean =>
    props.error !== undefined && props.error !== null && props.error !== '';
  return (
    <Show
      when={!props.loading}
      fallback={<LoadingState size="sm" variant="compact" />}
    >
      <div class="box gap-2">
        <Show when={props.surfaceExtra != null}>
          <div class="box mb-2">{props.surfaceExtra}</div>
        </Show>
        <Show when={searchable()}>
          <SelectSearch
            query={query()}
            onQuery={setQuery}
            label={props.searchPlaceholder ?? t`Search…`}
            listboxId={props.listboxId}
          />
        </Show>
        <Show when={hasError()}>
          <Notice tone="error">
            {t`Failed to load`}. {props.error}
          </Notice>
        </Show>
        <SelectOptions
          id={props.listboxId}
          label={props.listboxLabel}
          options={visibleOptions()}
          value={props.value}
          onPick={props.onPick}
          renderOption={props.renderOption}
          focusOnMount={!searchable()}
        />
      </div>
    </Show>
  );
}

function SelectPresentation(props: {
  detailed: boolean;
  open: boolean;
  setOpen: (next: boolean) => void;
  trigger: () => JSX.Element;
  body: () => JSX.Element;
  name: string | undefined;
  title: JSX.Element;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.detailed}
      fallback={
        <Popover
          label={props.name ?? t`Choose`}
          open={props.open}
          onOpenChange={props.setOpen}
          trigger={props.trigger}
          anchorWidth="fill"
          openCue="picker-open"
        >
          {props.body()}
        </Popover>
      }
    >
      {props.trigger()}
      <ResponsiveSurface
        visible={props.open}
        cues={{ open: 'picker-open' }}
        onClose={() => props.setOpen(false)}
        title={props.title}
        label={props.name}
        scroll={false}
      >
        {props.body()}
      </ResponsiveSurface>
    </Show>
  );
}

/**
 * `Select` -- the one single-choice control: a labelled trigger row showing
 * the current option, opening a dropdown for simple choices and a content panel for search or additional content with a
 * `role="listbox"` of options (single select).
 *
 * The surface uses `scroll={false}` so only the option list scrolls; the
 * title/close header stays pinned.
 *
 * Pass `loading` / `error` for async option lists -- status renders inside the
 * open surface; the trigger stays pressable unless `disabled` is set. Set
 * `searchable` to add a filter box above the options (focus lands there
 * instead of on the selected option).
 */
export function Select<T extends SelectValue = string>(
  props: SelectProps<T>
): JSX.Element {
  const { t } = useLingui();
  const cue = useUiCue();
  const [open, setOpen] = createSignal(false);
  const listboxId = `select-listbox-${createUniqueId()}`;
  const selected = createMemo(() =>
    props.options.find((option) => option.value === props.value)
  );
  const title = (): JSX.Element =>
    resolveTitle(props.surfaceTitle, props.label, t`Choose`);
  const name = (): string | undefined =>
    accessibleName(props['aria-label'], props.label);
  const handlePick = (next: T): void => {
    cue('picker-select');
    props.onValueChange(next);
    setOpen(false);
  };
  const trigger = (): JSX.Element => (
    <SelectTrigger
      selected={selected()}
      placeholder={props.placeholder ?? t`Select…`}
      disabled={props.disabled === true}
      size={props.size ?? 'md'}
      open={open()}
      listboxId={listboxId}
      aria-label={name()}
      dataSet={props.triggerDataSet}
    />
  );
  const body = (): JSX.Element => (
    <SelectSurfaceBody
      {...props}
      onPick={handlePick}
      listboxId={listboxId}
      listboxLabel={name()}
    />
  );
  return (
    <SelectParts.Root<T>
      items={pickerItems(props.options, props.loading === true)}
      disabled={props.disabled === true}
      value={props.value}
      open={open()}
      onOpenChange={(next) => setOpen(next)}
      onValueChange={(value) => {
        if (
          value !== null &&
          !props.loading &&
          !props.disabled &&
          props.options.some(
            (option) => option.value === value && !option.disabled
          )
        )
          handlePick(value);
      }}
    >
      <div
        class="box"
        {...dataAttrs({ component: 'Select', ...props.dataSet })}
      >
        <Show when={props.label !== undefined}>
          <SelectLabel label={props.label} />
        </Show>
        <SelectPresentation
          detailed={
            props.searchable === true ||
            props.surfaceExtra != null ||
            props.surfaceTitle != null
          }
          open={open()}
          setOpen={setOpen}
          trigger={trigger}
          body={body}
          name={name()}
          title={title()}
        />
      </div>
    </SelectParts.Root>
  );
}
