import type {
  ComboboxFilterOption,
  ComboboxOption,
  ComboboxValue,
} from './combobox-types';

export function defaultFilterOption<T extends ComboboxValue>(
  option: ComboboxOption<T>,
  query: string
): boolean {
  const trimmed = query.trim().toLowerCase();
  if (trimmed.length === 0) return true;
  if (option.searchText !== undefined) {
    return option.searchText.toLowerCase().includes(trimmed);
  }
  if (typeof option.label === 'string') {
    return option.label.toLowerCase().includes(trimmed);
  }
  return true;
}

export function filterComboboxOptions<T extends ComboboxValue>(
  options: readonly ComboboxOption<T>[],
  query: string,
  filterOption: ComboboxFilterOption<T> | undefined
): ComboboxOption<T>[] {
  const predicate = filterOption ?? defaultFilterOption;
  return options.filter((option) => predicate(option, query));
}

export function clampHighlightedIndex(prev: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(prev, 0), count - 1);
}
