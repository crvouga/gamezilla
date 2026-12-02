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
  const known = createMemo(() => {
    switch (state().availability) {
      case 'available':
        return true;
      default:
        return false;
    }
  });
  const source = createMemo(() => {
    const current = state();
    switch (current.availability) {
      case 'available':
        return current.value;
      default:
        return null;
    }
  });
  const loading = createMemo(() => {
    const current = state();
    switch (current.availability) {
      case 'reading':
        return true;
      case 'denied':
        return false;
      case 'available':
        return current.sync.kind === 'refreshing';
      case 'not_downloaded':
        return (
          current.sync.kind === 'refreshing' || current.sync.kind === 'synced'
        );
    }
  });
  const error = createMemo(() => {
    const current = state();
    switch (current.availability) {
      case 'reading':
      case 'denied':
        return null;
      case 'available':
      case 'not_downloaded':
        return current.sync.kind === 'failed' ||
          current.sync.kind === 'retrying'
          ? new Error(`The saved ${file.name} could not be checked.`)
          : null;
    }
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
