import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';

export type SearchResultSlots = {
  readonly userRow?: (user: UserSearchResult, query: string) => JSX.Element;
  readonly aside?: () => JSX.Element;
  readonly requests?: () => JSX.Element;
  readonly suggestions?: () => JSX.Element;
};

const SearchResultSlotsContext =
  defineContext<SearchResultSlots>('SearchResultSlots');

export const SearchResultSlotsProvider = SearchResultSlotsContext.Provider;

export function useSearchResultSlots(): SearchResultSlots {
  return SearchResultSlotsContext.useOptional() ?? {};
}
