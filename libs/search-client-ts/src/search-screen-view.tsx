import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { searchResultPhase } from '@libs/search-shared-ts/search-result-phase';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { CollectionScreen } from '@pkgs/ui-root-client-ts/collection-screen';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { SearchIcon, WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { SearchArt } from '@pkgs/ui-root-client-ts/illustration';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { useScreenActive } from '@pkgs/ui-root-client-ts/screen-focus';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Loading, Match, Show, Switch } from 'solid-js';
import { SearchRecentQueries } from './search-recent-queries';

const FIELD_ICON_SIZE = 'md';

const SearchResultsList = deferredComponent(
  () => import('./search-results-list'),
  'SearchResultsList'
);

export type PeopleSearchState = {
  readonly searching: boolean;
  readonly needsConnection: boolean;
  readonly failed: boolean;
  readonly rateLimited?: boolean;
  readonly results: readonly UserSearchResult[];
};

export type SearchScreenViewProps = {
  /** The text in the search field, as typed. */
  readonly query: string;
  /** Completed searches, newest first; shown while the field is empty. */
  readonly recentQueries: readonly string[];
  readonly search: PeopleSearchState;
  /** Set when the person may not search people; shown once they type. */
  readonly denial?: DenialView | undefined;
  /**
   * One result's row content, such as a person with friend pills. `query`
   * is the typed search, so the row can emphasise where it matched.
   */
  readonly renderUserRow: (
    user: UserSearchResult,
    query: string
  ) => JSX.Element;
  /**
   * What another sub adds to the desktop column, above the search's own
   * note on how to find people (such as friend requests waiting).
   */
  readonly aside?: JSX.Element | undefined;
  /**
   * What another sub puts under the search field on a phone, which has no
   * desktop column (such as an entry to the friend requests waiting).
   */
  readonly requests?: JSX.Element | undefined;
  readonly onQueryChange: (query: string) => void;
  readonly onSelectRecent: (query: string) => void;
  readonly onClearRecent: () => void;
};

type SearchResultsProps = {
  readonly query: string;
  readonly search: PeopleSearchState;
  readonly renderUserRow: (
    user: UserSearchResult,
    query: string
  ) => JSX.Element;
};

function SearchRateLimitNotice(): JSX.Element {
  return (
    <Notice tone="info" dataSet={{ testid: 'search-rate-limited' }}>
      <Trans>
        Too many searches. Please wait a minute; this search will retry
        automatically.
      </Trans>
    </Notice>
  );
}

function SearchNeedsConnection(props: {
  readonly failed: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.failed}
      fallback={
        <EmptyState
          variant="compact"
          icon={SearchArt}
          title={<Trans>Search needs a connection</Trans>}
          body={
            <Trans>You're offline. Search again once you're back online.</Trans>
          }
          dataSet={{ testid: Handles.searchNeedsConnection }}
        />
      }
    >
      <Notice tone="error" dataSet={{ testid: Handles.searchNeedsConnection }}>
        <Trans>
          Search needs a connection. We couldn't reach the server. Search again
          once you're back online.
        </Trans>
      </Notice>
    </Show>
  );
}

function SearchResultsBody(props: SearchResultsProps): JSX.Element {
  return (
    <>
      <Show when={props.search.needsConnection}>
        <Notice
          tone="info"
          icon={WifiOffIcon}
          dataSet={{ testid: Handles.searchOfflineResults }}
        >
          <Trans>
            You're offline, so some people may not show up until you're back
            online.
          </Trans>
        </Notice>
      </Show>
      <Loading fallback={<LoadingState variant="compact" />}>
        <SearchResultsList
          results={props.search.results}
          query={props.query.trim()}
          renderUserRow={props.renderUserRow}
        />
      </Loading>
    </>
  );
}

function SearchPhaseContent(props: SearchResultsProps): JSX.Element {
  const { t } = useLingui();
  const phase = () =>
    searchResultPhase({
      searching: props.search.searching,
      needsConnection: props.search.needsConnection,
      resultCount: props.search.results.length,
    });
  return (
    <Switch>
      <Match when={phase() === 'needs-connection'}>
        <SearchNeedsConnection failed={props.search.failed} />
      </Match>
      <Match when={phase() === 'searching'}>
        <LoadingState
          variant="compact"
          caption={t`Searching…`}
          dataSet={{ testid: Handles.searchLoading }}
        />
      </Match>
      <Match when={phase() === 'empty'}>
        <EmptyState
          variant="compact"
          icon={SearchArt}
          title={<Trans>No people found</Trans>}
          body={<Trans>Check the spelling or try a different username.</Trans>}
          dataSet={{ testid: Handles.searchEmpty }}
        />
      </Match>
      <Match when={phase() === 'results'}>
        <SearchResultsBody
          query={props.query}
          search={props.search}
          renderUserRow={props.renderUserRow}
        />
      </Match>
    </Switch>
  );
}

function SearchResults(props: SearchResultsProps): JSX.Element {
  return (
    <>
      <Show when={props.search.rateLimited}>
        <SearchRateLimitNotice />
      </Show>
      <Show when={!props.search.rateLimited || props.search.results.length > 0}>
        <SearchPhaseContent
          query={props.query}
          search={props.search}
          renderUserRow={props.renderUserRow}
        />
      </Show>
    </>
  );
}

function SearchHowTo(): JSX.Element {
  return (
    <Surface kind="panel" padding="lg" gap="sm">
      <H2 size="label">
        <Trans>How to find people</Trans>
      </H2>
      <P variant="caption">
        <Trans>
          Every username is unique. Ask a friend for theirs and type the start
          of it.
        </Trans>
      </P>
      <P variant="caption">
        <Trans>
          Add them as a friend, then invite them to a space to play together.
        </Trans>
      </P>
    </Surface>
  );
}

function SearchAside(props: {
  readonly extra: JSX.Element | undefined;
}): JSX.Element {
  return (
    <StackVertical gap="xl">
      {props.extra}
      <SearchHowTo />
    </StackVertical>
  );
}

function SearchIdleState(): JSX.Element {
  return (
    <EmptyState
      icon={SearchArt}
      title={<Trans>Search by username</Trans>}
      body={<Trans>Add friends and invite them to spaces.</Trans>}
    />
  );
}

/**
 * `/search`, presentational: the people search field, recent searches or
 * the idle invitation while it is empty, and for a typed query its
 * searching, results, nobody-found, offline, failed and denied states.
 * On a desktop a column beside the results holds what another sub adds
 * (friend requests waiting) over how finding people works; a phone has the
 * same requests as an entry under the field instead.
 * `SearchScreen` wires the debounced search, history and permission.
 */
export function SearchScreenView(props: SearchScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const trimmed = () => props.query.trim();
  const showRecent = () => trimmed().length === 0;
  const mode = useLayoutMode();
  const active = useScreenActive();
  const aside = <SearchAside extra={props.aside} />;
  return (
    <CollectionScreen
      screenId="search"
      breadcrumbs={[{ name: t`Find people` }]}
      aside={aside}
      controls={
        <>
          <TextInput
            name="people-search"
            value={props.query}
            onChangeText={(query) => props.onQueryChange(query)}
            placeholder={t`Search people by username`}
            aria-label={t`Search people`}
            startAdornment={
              <SearchIcon size={FIELD_ICON_SIZE} tone="secondary" />
            }
            autocapitalize="none"
            autocorrect="off"
            autofocus={active()}
            dataSet={{ testid: Handles.searchInput, sensitive: 'true' }}
          />
          <Show when={mode() === 'compact'}>{props.requests}</Show>
        </>
      }
    >
      <Show when={showRecent() && props.recentQueries.length === 0}>
        <SearchIdleState />
      </Show>
      <Show when={showRecent() && props.recentQueries.length > 0}>
        <SearchRecentQueries
          queries={props.recentQueries}
          onSelect={(query) => props.onSelectRecent(query)}
          onClear={() => props.onClearRecent()}
        />
      </Show>
      <Show when={!showRecent() ? props.denial : undefined}>
        {(denial) => <DenialSurfaceView denial={denial()} variant="compact" />}
      </Show>
      <Show when={!showRecent() && props.denial === undefined}>
        <SearchResults
          query={trimmed()}
          search={props.search}
          renderUserRow={props.renderUserRow}
        />
      </Show>
    </CollectionScreen>
  );
}
