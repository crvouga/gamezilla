import {
  clampHighlightedIndex,
  filterComboboxOptions,
} from '@pkgs/ui-root-shared-ts/combobox-filter';
import type { ComboboxKeyEvent } from '@pkgs/ui-root-shared-ts/combobox-key-nav';
import { handleComboboxKeyNav } from '@pkgs/ui-root-shared-ts/combobox-key-nav';
import {
  isMultipleComboboxProps,
  removeSelectedValue,
  selectedOptionsFor,
  toggleSelectedValue,
} from '@pkgs/ui-root-shared-ts/combobox-selection';
import type {
  ComboboxOption,
  ComboboxProps,
  ComboboxValue,
} from '@pkgs/ui-root-shared-ts/combobox-types';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';

import { selectedPickerValues } from './picker-parts';
import { useUiCue } from './theme-context/index';

export type ComboboxController<T extends ComboboxValue> = {
  multiple: Accessor<boolean>;
  open: Accessor<boolean>;
  query: Accessor<string>;
  setQuery: (query: string) => void;
  filtered: Accessor<ComboboxOption<T>[]>;
  highlightedIndex: Accessor<number>;
  multiValues: Accessor<readonly T[]>;
  singleValue: Accessor<T | null>;
  selectedSingle: Accessor<ComboboxOption<T> | undefined>;
  selectedMulti: Accessor<ComboboxOption<T>[]>;
  selectedSet: Accessor<ReadonlySet<T> | undefined>;
  openSurface: () => void;
  handleClose: () => void;
  handlePick: (next: T) => void;
  setSelection: (value: T | T[] | null) => void;
  handleClear: () => void;
  removeMultiValue: (value: T) => void;
  onKey: (event: ComboboxKeyEvent) => void;
};

function createOpenState<T extends ComboboxValue>(props: ComboboxProps<T>) {
  const [internalOpen, setInternalOpen] = createSignal(false);
  const open = (): boolean => props.open ?? internalOpen();
  const setOpen = (next: boolean): void => {
    props.onOpenChange?.(next);
    if (props.open === undefined) setInternalOpen(next);
  };
  return { open, setOpen };
}

function createQueryState<T extends ComboboxValue>(props: ComboboxProps<T>) {
  const [internalQuery, setInternalQuery] = createSignal('');
  const controlled = (): boolean => props.onQueryChange !== undefined;
  const query = (): string =>
    controlled() ? (props.query ?? '') : internalQuery();
  const setQuery = (next: string): void => {
    if (controlled()) props.onQueryChange?.(next);
    else setInternalQuery(next);
  };
  const resetInternal = (): void => {
    if (!controlled()) setInternalQuery('');
  };
  return { query, setQuery, resetInternal };
}

function createHighlight(
  open: Accessor<boolean>,
  query: Accessor<string>,
  count: Accessor<number>
) {
  const [highlightedIndex, setIndex] = createSignal(() => {
    open();
    query();
    return 0;
  });
  createEffect(count, (n) => {
    setIndex((prev) => clampHighlightedIndex(prev, n));
  });
  const setHighlightedIndex = (updater: (prev: number) => number): void => {
    setIndex((prev) => clampHighlightedIndex(updater(prev), count()));
  };
  return { highlightedIndex, setHighlightedIndex };
}

function setPickerSelection<T extends ComboboxValue>(
  props: ComboboxProps<T>,
  value: T | T[] | null,
  pick: (next: T) => void
): void {
  if (props.disabled || props.loading || value === null) return;
  if (isMultipleComboboxProps(props)) {
    if (!Array.isArray(value)) return;
    const candidates = [
      ...props.options,
      ...(props.value ?? []).map((item) => ({ value: item })),
    ];
    const selected = selectedPickerValues(candidates, value);
    if (selected !== undefined) props.onValueChange(selected);
  } else if (
    !Array.isArray(value) &&
    props.options.some((option) => option.value === value)
  ) {
    pick(value);
  }
}

function createSelection<T extends ComboboxValue>(props: ComboboxProps<T>) {
  const multiple = (): boolean => isMultipleComboboxProps(props);
  const multiValues = (): readonly T[] =>
    isMultipleComboboxProps(props) ? (props.value ?? []) : [];
  const singleValue = (): T | null =>
    isMultipleComboboxProps(props) ? null : (props.value ?? null);
  const selectedMulti = createMemo(() =>
    multiple() ? selectedOptionsFor(props.options, multiValues()) : []
  );
  const selectedSet = createMemo((): ReadonlySet<T> | undefined =>
    multiple() ? new Set(multiValues()) : undefined
  );
  const selectedSingle = createMemo(() => {
    if (multiple()) return undefined;
    return props.options.find((option) => option.value === singleValue());
  });
  return {
    multiple,
    multiValues,
    singleValue,
    selectedMulti,
    selectedSet,
    selectedSingle,
  };
}

function createMultiValueActions<T extends ComboboxValue>(
  props: ComboboxProps<T>,
  selection: ReturnType<typeof createSelection<T>>
) {
  const handleClear = (): void => {
    if (isMultipleComboboxProps(props)) props.onValueChange([]);
  };
  const removeMultiValue = (value: T): void => {
    if (isMultipleComboboxProps(props)) {
      props.onValueChange(removeSelectedValue(selection.multiValues(), value));
    }
  };
  return { handleClear, removeMultiValue };
}

function createKeyHandler<T extends ComboboxValue>(args: {
  open: Accessor<boolean>;
  query: Accessor<string>;
  filtered: Accessor<ComboboxOption<T>[]>;
  highlightedIndex: Accessor<number>;
  setHighlightedIndex: (updater: (prev: number) => number) => void;
  selection: ReturnType<typeof createSelection<T>>;
  handlePick: (next: T) => void;
  removeMultiValue: (value: T) => void;
}): (event: ComboboxKeyEvent) => void {
  return (event) => {
    if (!args.open()) return;
    handleComboboxKeyNav({
      event,
      optionCount: args.filtered().length,
      highlightedIndex: args.highlightedIndex(),
      setHighlightedIndex: args.setHighlightedIndex,
      onActivate: () => {
        const option = args.filtered()[args.highlightedIndex()];
        if (option !== undefined) args.handlePick(option.value);
      },
      onBackspaceEmpty: () => {
        if (!args.selection.multiple()) return;
        const values = args.selection.multiValues();
        const last = values[values.length - 1];
        if (last !== undefined) args.removeMultiValue(last);
      },
      query: args.query(),
    });
  };
}

function createPickHandler<T extends ComboboxValue>(args: {
  props: ComboboxProps<T>;
  cue: ReturnType<typeof useUiCue>;
  selection: ReturnType<typeof createSelection<T>>;
  handleClose: () => void;
}): (next: T) => void {
  const { props, cue, selection, handleClose } = args;
  return (next) => {
    cue(isMultipleComboboxProps(props) ? 'pick' : 'picker-select');
    if (isMultipleComboboxProps(props)) {
      props.onValueChange(toggleSelectedValue(selection.multiValues(), next));
      return;
    }
    props.onValueChange(next);
    handleClose();
  };
}

export function useComboboxController<T extends ComboboxValue>(
  props: ComboboxProps<T>
): ComboboxController<T> {
  const cue = useUiCue();
  const { open, setOpen } = createOpenState(props);
  const { query, setQuery, resetInternal } = createQueryState(props);
  const filtered = createMemo(() =>
    filterComboboxOptions(props.options, query(), props.filterOption)
  );
  const { highlightedIndex, setHighlightedIndex } = createHighlight(
    open,
    query,
    () => filtered().length
  );
  const selection = createSelection(props);

  const handleClose = (): void => {
    setOpen(false);
    resetInternal();
  };
  const openSurface = (): void => {
    resetInternal();
    setOpen(true);
  };
  const handlePick = createPickHandler({ props, cue, selection, handleClose });
  const { handleClear, removeMultiValue } = createMultiValueActions(
    props,
    selection
  );
  const onKey = createKeyHandler({
    open,
    query,
    filtered,
    highlightedIndex,
    setHighlightedIndex,
    selection,
    handlePick,
    removeMultiValue,
  });

  return {
    ...selection,
    open,
    query,
    setQuery,
    filtered,
    highlightedIndex,
    openSurface,
    handleClose,
    handlePick,
    setSelection: (value) => setPickerSelection(props, value, handlePick),
    handleClear,
    removeMultiValue,
    onKey,
  };
}
