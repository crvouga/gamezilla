import { storedText } from '@libs/moderation-shared-ts/user-written';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import { ScreenBodyVirtualList } from '@pkgs/ui-root-client-ts/screen-body-virtual-list';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';

function SearchResultRow(props: {
  readonly user: UserSearchResult;
  readonly query: string;
  readonly render: (user: UserSearchResult, query: string) => JSX.Element;
}): JSX.Element {
  return (
    <StackVertical testId={Handles.searchResultRow}>
      <StackVertical
        self="stretch"
        paddingX="lg"
        testId={Handles.searchUserResult(storedText(props.user.username))}
      >
        {props.render(props.user, props.query)}
      </StackVertical>
    </StackVertical>
  );
}

export function SearchResultsList(props: {
  readonly results: readonly UserSearchResult[];
  readonly query: string;
  readonly renderUserRow: (
    user: UserSearchResult,
    query: string
  ) => JSX.Element;
}): JSX.Element {
  return (
    <ScreenBodyVirtualList
      dataSet={{ testid: Handles.searchResults, sensitive: 'true' }}
      items={props.results}
      keyExtractor={(user) => user.userId}
      estimateSize={60}
      panel
      renderItem={(user) => (
        <SearchResultRow
          user={user}
          query={props.query}
          render={props.renderUserRow}
        />
      )}
    />
  );
}
