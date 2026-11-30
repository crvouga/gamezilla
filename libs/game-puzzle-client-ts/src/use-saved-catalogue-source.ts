import type { SavedCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { createEffect, createMemo, createSignal } from 'solid-js';
import { useCatalogueSourceApi } from './catalogue-source-api';

/** Availability is metadata of the shared external file, refreshed on opening or reconnect. */
export function useSavedCatalogueSource(
  file: Pick<PuzzleCatalogueSource, 'key' | 'name'>,
  allowed: () => boolean
) {
  const api = useCatalogueSourceApi(file);
  const enabled = createMemo(allowed);
  const [revision, setRevision] = createSignal(0);
  const [source, setSource] = createSignal<SavedCatalogueSource | null>(null);
  const [known, setKnown] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<Error | null>(null);
  createEffect(
    () => {
      revision();
      return enabled();
    },
    (on) => {
      if (!on) {
        setLoading(false);
        return;
      }
      const controller = new AbortController();
      setKnown(false);
      setLoading(true);
      setError(null);
      void api
        .read(controller.signal)
        .then((value) => {
          if (controller.signal.aborted) return;
          setSource(value);
          setKnown(true);
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted)
            setError(cause instanceof Error ? cause : new Error(String(cause)));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => controller.abort();
    }
  );
  return {
    source,
    known,
    loading,
    error,
    setSource,
    reload: () => setRevision((value) => value + 1),
  };
}
