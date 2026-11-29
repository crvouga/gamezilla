/** @jsxImportSource @solidjs/web */

import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import { SearchIcon } from '@pkgs/ui-root-client-ts/icons';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';

export type CatalogListSearchProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: LocalizedString;
};

/**
 * Fixed search field for {@link CatalogList}.
 */
export function CatalogListSearch(props: CatalogListSearchProps): JSX.Element {
  return (
    <TextInput
      type="search"
      value={props.value}
      onChangeText={props.onChangeText}
      placeholder={props.placeholder}
      aria-label={props.placeholder}
      autocorrect="off"
      autocapitalize="none"
      startAdornment={<SearchIcon size={18} />}
    />
  );
}
