import { profilesByIds } from '@libs/profile-shared-ts/profiles-by-ids-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createEffect, createMemo } from 'solid-js';

const MAX_SYNCED_PROFILES = 200;

function chunkIds(list: readonly string[]): string[][] {
  return Array.from(
    { length: Math.ceil(list.length / MAX_SYNCED_PROFILES) },
    (_, index) =>
      list.slice(index * MAX_SYNCED_PROFILES, (index + 1) * MAX_SYNCED_PROFILES)
  );
}

export function useSyncedProfiles(ids: Accessor<readonly string[]>): void {
  const engine = useSyncEngine();
  const wanted = createMemo(
    () => [...new Set(ids().filter((id) => id.length > 0))].sort(),
    { equals: (a, b) => a.join('\n') === b.join('\n') }
  );
  createEffect(
    () => wanted(),
    (list) => {
      const subscriptions = chunkIds(list).map((ids) =>
        engine.subscribeQuery(profilesByIds.name, { ids })
      );
      return () => {
        for (const subscription of subscriptions) subscription.unsubscribe();
      };
    }
  );
}
