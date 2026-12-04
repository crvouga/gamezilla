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

function isPickableValue<T extends SelectValue>(
  props: SelectProps<T>,
  value: T
): boolean {
  return (
    !props.loading &&
    !props.disabled &&
    props.options.some((option) => option.value === value && !option.disabled)
  );
}

type SelectChrome<T extends SelectValue> = {
  readonly props: SelectProps<T>;
  readonly selected: SelectOption<T> | undefined;
  readonly open: boolean;
  readonly listboxId: string;
  readonly name: string | undefined;
  readonly placeholder: string;
  readonly onPick: (next: T) => void;
};

function SelectMenuButton<T extends SelectValue>(props: {
  chrome: () => SelectChrome<T>;
}): JSX.Element {
  return (
    <SelectTrigger
      selected={props.chrome().selected}
      placeholder={props.chrome().placeholder}
      disabled={props.chrome().props.disabled === true}
      size={props.chrome().props.size ?? 'md'}
      open={props.chrome().open}
      listboxId={props.chrome().listboxId}
      aria-label={props.chrome().name}
      dataSet={props.chrome().props.triggerDataSet}
    />
  );
}

function selectBody<T extends SelectValue>(
  chrome: SelectChrome<T>
): JSX.Element {
  return (
    <SelectSurfaceBody
      {...chrome.props}
      onPick={chrome.onPick}
      listboxId={chrome.listboxId}
      listboxLabel={chrome.name}
    />
  );
}

function selectControl<T extends SelectValue>(args: {
  props: SelectProps<T>;
  open: () => boolean;
  setOpen: (next: boolean) => void;
  onPick: (next: T) => void;
  name: () => string | undefined;
  title: () => JSX.Element;
  trigger: () => JSX.Element;
  body: () => JSX.Element;
}): JSX.Element {
  return (
    <SelectParts.Root<T>
      items={pickerItems(args.props.options, args.props.loading === true)}
      disabled={args.props.disabled === true}
      value={args.props.value}
      open={args.open()}
      onOpenChange={(next) => args.setOpen(next)}
      onValueChange={(value) => {
        if (value !== null && isPickableValue(args.props, value))
          args.onPick(value);
      }}
    >
      <div
        class="box"
        {...dataAttrs({ component: 'Select', ...args.props.dataSet })}
      >
        <Show when={args.props.label !== undefined}>
          <SelectLabel label={args.props.label} />
        </Show>
        <SelectPresentation
          detailed={
            args.props.searchable === true ||
            args.props.surfaceExtra != null ||
            args.props.surfaceTitle != null
          }
          open={args.open()}
          setOpen={args.setOpen}
          trigger={args.trigger}
          body={args.body}
          name={args.name()}
          title={args.title()}
        />
      </div>
    </SelectParts.Root>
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
 * the current option. A simple choice opens a dropdown. Search or extra
 * content opens a panel. Both contain a `role="listbox"` of options.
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
  const name = (): string | undefined =>
    accessibleName(props['aria-label'], props.label);
  const title = (): JSX.Element =>
    resolveTitle(props.surfaceTitle, props.label, t`Choose`);
  const handlePick = (next: T): void => {
    cue('picker-select');
    props.onValueChange(next);
    setOpen(false);
  };
  const chrome = (): SelectChrome<T> => ({
    props,
    selected: selected(),
    open: open(),
    listboxId,
    name: name(),
    placeholder: props.placeholder ?? t`Select…`,
    onPick: handlePick,
  });
  return selectControl({
    props,
    open,
    setOpen,
    onPick: handlePick,
    name,
    title,
    trigger: () => <SelectMenuButton chrome={chrome} />,
    body: () => selectBody(chrome()),
  });
}
