import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameText } from '@libs/moderation-shared-ts/display';
import {
  storedText,
  type UserWritten,
} from '@libs/moderation-shared-ts/user-written';
import { useKnownUserProfiles } from '@libs/user-search-client-ts/use-known-user-profiles';
import {
  UserSearchDenied,
  useDebouncedUserSearchEffect,
} from '@libs/user-search-client-ts/use-user-search';
import {
  type CreateAsyncResult,
  createAsync,
} from '@pkgs/async-root-client-ts/solid';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  Show,
  untrack,
} from 'solid-js';
import type {
  SpaceAddCandidate,
  SpaceAddOutcome,
} from './space-share-add-people-view';
import { SpaceShareAddPeopleView } from './space-share-add-people-view';
import { useAddSpaceUser } from './use-add-space-user';

type FoundProfile = {
  readonly userId: string;
  readonly username: UserWritten<'username'>;
  readonly avatarConfig?: string | null | undefined;
};

function useAddCandidates(
  listedIds: () => ReadonlySet<string>,
  known: ReturnType<typeof useKnownUserProfiles>,
  search: ReturnType<typeof useDebouncedUserSearchEffect>
): Accessor<readonly SpaceAddCandidate[]> {
  const moderation = useModeration();
  return createMemo((): readonly SpaceAddCandidate[] =>
    [
      ...new Map(
        [...known.profiles(), ...search.results].map(
          (profile: FoundProfile) => [profile.userId, profile]
        )
      ).values(),
    ]
      .filter((profile) => !listedIds().has(profile.userId))
      .map((profile) => ({
        id: profile.userId,
        name: usernameText(moderation(), profile.username, profile.userId),
        avatarConfig: profile.avatarConfig ?? null,
        bot: false,
        searchText: storedText(profile.username),
      }))
  );
}

type Addition = CreateAsyncResult<string, [id: string, name: string]>;

function useAdditionOutcome(
  addition: Addition,
  picked: Accessor<SpaceAddCandidate | null>
): Accessor<SpaceAddOutcome | undefined> {
  return createMemo((): SpaceAddOutcome | undefined => {
    const state = addition.state();
    if (state.status === 'success' && state.value !== null) {
      return { kind: 'added', name: state.value };
    }
    if (state.status !== 'error') return undefined;
    return {
      kind: 'failed',
      name: untrack(picked)?.name ?? '',
      reason: state.error.message,
    };
  });
}

/**
 * Wires {@link SpaceShareAddPeopleView} to people search and adding. How an
 * addition went is a line under the search: who was added, or why not, with a
 * way to retry.
 */
export function SpaceShareAddPeople(props: {
  readonly spaceId: string;
  readonly listedIds: ReadonlySet<string>;
}): JSX.Element {
  const add = useAddSpaceUser();
  const [query, setQuery] = createSignal('');
  const search = useDebouncedUserSearchEffect(query);
  const known = useKnownUserProfiles(query);
  const [lastPick, setLastPick] = createSignal<SpaceAddCandidate | null>(null);
  const addition = createAsync({
    operation: async (_context, id: string, name: string) => {
      await add(props.spaceId, id);
      setQuery('');
      return name;
    },
  });
  usePendingOperation(addition.loading, () =>
    addition.cancelAll('Leaving while adding a person')
  );

  const candidates = useAddCandidates(() => props.listedIds, known, search);

  const run = (person: SpaceAddCandidate): void => {
    setLastPick(person);
    void addition.run(person.id, person.name).catch(() => undefined);
  };
  const outcome = useAdditionOutcome(addition, lastPick);
  const retry = (): void => {
    const pick = lastPick();
    if (pick !== null) run(pick);
  };

  return (
    <SpaceShareAddPeopleView
      query={query()}
      onQueryChange={setQuery}
      candidates={candidates()}
      searching={search.searching || known.isLoading()}
      adding={addition.loading()}
      searchDenied={
        <Show when={!search.canSearch}>
          <UserSearchDenied />
        </Show>
      }
      onPick={run}
      outcome={outcome()}
      onRetry={retry}
    />
  );
}
