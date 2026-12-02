import { catalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { createEffect, createMemo, untrack } from 'solid-js';

export function useSavedCatalogueSource(
  file: Pick<PuzzleCatalogueSource, 'key' | 'name'>
) {
  const connection = useSyncEngine();
  const state = createQuery(catalogueSource, () => ({ key: file.key }));
  createEffect(
    () => {
      untrack(state);
    },
    () => {
      void connection.refreshQueries();
    }
  );
  const known = createMemo(() => state().availability === 'available');
  const source = createMemo(() => {
    const current = state();
    return current.availability === 'available' ? current.value : null;
  });
  const loading = createMemo(() => {
    const current = state();
    if (current.availability === 'reading') return true;
    if (current.availability === 'denied') return false;
    if (current.sync.kind === 'refreshing') return true;
    return (
      current.availability === 'not_downloaded' &&
      current.sync.kind !== 'offline' &&
      current.sync.kind !== 'failed' &&
      current.sync.kind !== 'retrying'
    );
  });
  const error = createMemo(() => {
    const current = state();
    if (current.availability === 'reading' || current.availability === 'denied')
      return null;
    const failed =
      current.sync.kind === 'failed' || current.sync.kind === 'retrying';
    return failed
      ? new Error(`The saved ${file.name} could not be checked.`)
      : null;
  });
  return {
    source,
    known,
    loading,
    error,
    reload: () => {
      void connection.refreshQueries();
    },
  };
}
