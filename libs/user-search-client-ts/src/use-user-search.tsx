import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { displayUsername } from '@libs/moderation-shared-ts/display';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import {
  DenialSurfaceView,
  type DenialView,
} from '@libs/permissions-client-ts/denial-surface-view';
import { useCan, useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import {
  USER_SEARCH_DEBOUNCE_MS,
  USER_SEARCH_MAX_RESULTS,
} from '@libs/user-search-shared-ts/user-search-types';
import { usernamePrefix } from '@libs/user-search-shared-ts/username-prefix';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import {
  useSyncEngine,
  useSyncEngineInstance,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { FriendsArt } from '@pkgs/ui-root-client-ts/illustration';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';

type SearchHitRow = {
  readonly id: string;
  readonly username: UserWritten<'username'>;
  readonly avatar_config: string | null;
};

function emptySearchSql(): Sql<SearchHitRow> {
  return sql<SearchHitRow>`
    SELECT
      CAST(NULL AS TEXT) AS id,
      CAST(NULL AS TEXT) AS username,
      CAST(NULL AS TEXT) AS avatar_config
    WHERE false
  `;
}

function searchHitsSql(myId: string, query: string): Sql<SearchHitRow> {
  if (myId.length === 0 || query.length === 0) {
    return emptySearchSql();
  }
  const likeQuery = usernamePrefix(query);
  return sql<SearchHitRow>`
    SELECT
      p.id,
      p.username,
      p.avatar_config
    FROM profile AS p
    WHERE p.id <> ${myId}
      AND p.deleted_at IS NULL
      AND p.username_norm <> ''
      AND p.username_norm LIKE ${likeQuery} ESCAPE '!'
      AND NOT EXISTS (
        -- Someone who blocked me cannot be found by me. Someone I blocked
        -- still can: their row is where I unblock them (there is no other).
        SELECT 1
        FROM friends_blocks AS b
        WHERE b.deleted_at IS NULL
          AND b.blocker_id = p.id
          AND b.blocked_id = ${myId}
      )
    ORDER BY p.username_norm ASC
    LIMIT ${USER_SEARCH_MAX_RESULTS}
  `;
}

function mapSearchHit(row: SearchHitRow): UserSearchResult {
  return {
    userId: row.id,
    username: row.username,
    avatarConfig: row.avatar_config,
  };
}

function useDebouncedSearchQuery(
  query: Accessor<string>,
  canSearch: Accessor<boolean>,
  setAwaitingSync: (value: boolean) => void
): Accessor<string> {
  const timers = useTimers();
  const [debouncedQuery, setDebouncedQuery] = createSignal('');
  const wanted = createMemo(() => query().trim());
  createEffect(
    () => ({ trimmed: wanted(), allowed: canSearch() }),
    ({ trimmed, allowed }) => {
      if (!allowed || trimmed.length === 0) {
        setDebouncedQuery('');
        setAwaitingSync(false);
        return;
      }

      const handle = timers.setTimeout(() => {
        if (untrack(debouncedQuery) === trimmed) return;
        setDebouncedQuery(trimmed);
        setAwaitingSync(true);
      }, USER_SEARCH_DEBOUNCE_MS);

      return () => timers.clearTimeout(handle);
    }
  );

  return debouncedQuery;
}

type SearchSubscriptionOptions = {
  readonly debouncedQuery: Accessor<string>;
  readonly canSearch: Accessor<boolean>;
  readonly sync: ReturnType<typeof useSyncEngineInstance>;
  readonly setAwaitingSync: (value: boolean) => void;
  readonly setRateLimited: (value: boolean) => void;
  readonly onCompleted: ((query: string) => void) | undefined;
};

function subscribeSearchOnce(
  options: SearchSubscriptionOptions,
  initialQuery: string
): () => void {
  const { sync, setAwaitingSync, setRateLimited, onCompleted } = options;
  let cancelled = false;
  setAwaitingSync(true);
  const sub = sync.subscribeQuery(
    'searchProfiles',
    {
      query: initialQuery,
    },
    {
      onQueryNotice: (notice) => {
        if (!cancelled)
          setRateLimited(notice?.code === 'people_search_rate_limited');
      },
    }
  );
  void sub.waitForFirstSync().then(() => {
    if (cancelled) return;
    setAwaitingSync(false);
    onCompleted?.(initialQuery);
  });

  return () => {
    cancelled = true;
    sub.unsubscribe();
  };
}

function useSearchSubscription(options: SearchSubscriptionOptions): void {
  const { debouncedQuery, canSearch, setAwaitingSync, setRateLimited } =
    options;
  createEffect(
    () => ({ initialQuery: debouncedQuery(), allowed: canSearch() }),
    ({ initialQuery, allowed }) => {
      setRateLimited(false);
      if (!allowed || initialQuery.length === 0) {
        setAwaitingSync(false);
        return;
      }
      return subscribeSearchOnce(options, initialQuery);
    }
  );
}

function createSearchResults(
  myId: Accessor<string>,
  debouncedQuery: Accessor<string>,
  moderation: ReturnType<typeof useModeration>
) {
  const local = createQuery(() => searchHitsSql(myId(), debouncedQuery()));
  const rows = local.rows;
  const results = createMemo(() =>
    rows()
      .filter((row) => row.id.length > 0)
      .filter(
        (row) => !displayUsername(moderation(), row.username, row.id).masked
      )
      .map(mapSearchHit)
  );
  return { local, results };
}

export function useDebouncedUserSearchEffect(
  query: Accessor<string>,
  onCompleted?: (query: string) => void
) {
  const canSearch = useCan(PERMISSION.peopleSearch);
  const myId = useMyId();
  const sync = useSyncEngineInstance();
  const engine = useSyncEngine();
  const moderation = useModeration();
  const [awaitingSync, setAwaitingSync] = createSignal(false);
  const [rateLimited, setRateLimited] = createSignal(false);
  const debouncedQuery = useDebouncedSearchQuery(
    query,
    canSearch,
    setAwaitingSync
  );

  useSearchSubscription({
    debouncedQuery,
    canSearch,
    sync,
    setAwaitingSync,
    setRateLimited,
    onCompleted,
  });

  const { local, results } = createSearchResults(
    myId,
    debouncedQuery,
    moderation
  );

  const online = createMemo(() => engine.status().online);

  return {
    get results() {
      return results();
    },
    get searching() {
      const trimmed = query().trim();
      if (!canSearch() || trimmed.length === 0) return false;
      if (trimmed !== debouncedQuery()) return true;
      if (local.isLoading()) return true;
      return awaitingSync() && online() && !rateLimited();
    },
    get rateLimited() {
      return rateLimited();
    },
    get needsConnection() {
      return canSearch() && awaitingSync() && !online();
    },
    get failed() {
      const error = engine.status().lastError;
      return (
        canSearch() && awaitingSync() && error !== null && error.length > 0
      );
    },
    get canSearch() {
      return canSearch();
    },
  };
}

export function useUserSearchDenial(): Accessor<DenialView> {
  const decision = useDecision(PERMISSION.peopleSearch);
  return useDenialView({
    get decision() {
      return decision();
    },
    icon: FriendsArt,
    testId: Handles.searchDenied,
  });
}

/** What a caller who may not search people sees instead of results. */
export function UserSearchDenied(): JSX.Element {
  const denial = useUserSearchDenial();
  return <DenialSurfaceView denial={denial()} variant="compact" />;
}
