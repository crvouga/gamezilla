import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameText } from '@libs/moderation-shared-ts/display';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useKnownUserProfiles } from '@libs/user-search-client-ts/use-known-user-profiles';
import {
  UserSearchDenied,
  useDebouncedUserSearchEffect,
} from '@libs/user-search-client-ts/use-user-search';
import {
  type CreateAsyncResult,
  createAsync,
} from '@pkgs/async-root-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  Show,
  untrack,
} from 'solid-js';
import type { SpaceAddCandidate } from './space-share-add-people-view';
import { SpaceShareAddPeopleView } from './space-share-add-people-view';
import { useAddSpaceUser } from './use-add-space-user';

type FoundProfile = {
  readonly userId: string;
  readonly username: string;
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
        searchText: profile.username,
      }))
  );
}

type Addition = CreateAsyncResult<string, [id: string, name: string]>;

function useAdditionToasts(args: {
  readonly addition: Addition;
  readonly picked: Accessor<SpaceAddCandidate | null>;
  readonly retry: () => void;
}): void {
  const { t } = useLingui();
  const toast = useToast();
  createEffect(
    () => args.addition.state(),
    (state) => {
      if (state.status === 'success' && state.value !== null) {
        const added = state.value;
        toast.success(t`${added} added`, {
          dataSet: { testid: Handles.spaceAddSuccess },
        });
      }
      if (state.status !== 'error') return;
      const name = untrack(args.picked)?.name ?? '';
      const reason = state.error.message;
      toast.error(
        reason === ''
          ? t`Couldn't add ${name}`
          : t`Couldn't add ${name}. ${reason}`,
        { retry: { onClick: args.retry } }
      );
    }
  );
}

/**
 * Wires {@link SpaceShareAddPeopleView} to people search and adding. How an
 * addition went is a toast: who was added, or why not, with a way to retry.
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
  useAdditionToasts({
    addition,
    picked: lastPick,
    retry: () => {
      const pick = lastPick();
      if (pick !== null) run(pick);
    },
  });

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
    />
  );
}
