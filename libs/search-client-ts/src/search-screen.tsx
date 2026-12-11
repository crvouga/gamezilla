import {
  useDebouncedUserSearchEffect,
  useUserSearchDenial,
} from '@libs/user-search-client-ts/use-user-search';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { useSearchResultSlots } from './search-result-slots';
import { SearchScreenView } from './search-screen-view';
import { SearchUserResultRow } from './search-user-result-row';
import { useSearchHistory } from './use-search-history';

/** `/search`: wires `SearchScreenView` to the debounced people search and history. */
export function SearchScreen(): JSX.Element {
  const history = useSearchHistory();
  const [query, setQuery] = createSignal('');
  const state = useDebouncedUserSearchEffect(query, history.touch);
  const denial = useUserSearchDenial();
  const slots = useSearchResultSlots();
  return (
    <SearchScreenView
      aside={slots.aside?.()}
      requests={slots.requests?.()}
      suggestions={slots.suggestions?.()}
      query={query()}
      recentQueries={history.queries}
      search={state}
      denial={state.canSearch ? undefined : denial()}
      renderUserRow={(user, query) => (
        <SearchUserResultRow user={user} query={query} />
      )}
      onQueryChange={setQuery}
      onSelectRecent={setQuery}
      onClearRecent={history.clear}
    />
  );
}
