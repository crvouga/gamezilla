import {
  CATALOGUE_LOAD_QUERY,
  type CatalogueLoadRow,
  type CatalogueSourceOffer,
  catalogueLoadId,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { startCatalogueLoad } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-mutations';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import {
  useSyncEngine,
  useSyncEngineInstance,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createEffect, createMemo, createSignal } from 'solid-js';
import { useCatalogueLoadStop } from './use-catalogue-load-stop';
import { useCatalogueSourceUpload } from './use-catalogue-source-upload';
import { useSavedCatalogueSource } from './use-saved-catalogue-source';

/**
 * One game's catalogue load on this device: the person's permission, the
 * saved file, an upload of a chosen one, and the load's synced progress,
 * started and stopped through mutations.
 */
export function useCatalogueLoadJob(offer: CatalogueSourceOffer) {
  const decision = useDecision(PERMISSION.puzzlesManage);
  const connection = useSyncEngine();
  const mutations = useMutationClient();
  const createId = useCreateId();
  const allowed = () => decision().allowed && connection.status().online;
  const source = useSavedCatalogueSource(offer.source, allowed);
  const sourceUpload = useCatalogueSourceUpload(offer.source, source.setSource);
  createEffect(source.source, (saved) => {
    if (saved !== null) sourceUpload.setFile(null);
  });
  const id = catalogueLoadId(offer.namespace);
  const query = createQuery(
    () =>
      sql<CatalogueLoadRow>`SELECT * FROM chess_puzzle_load WHERE id = ${id} AND deleted_at IS NULL`
  );
  const ready = useLoadSubscription(offer.namespace, allowed);
  const start = async (): Promise<void> => {
    const saved = source.source();
    if (saved === null)
      throw new Error(`Save a ${offer.source.name} before adding puzzles.`);
    const result = await mutations.mutate(startCatalogueLoad, {
      namespace: offer.namespace,
      source: offer.source.key,
      uploadId: createId(),
      sourceId: saved.id,
      filename: saved.filename,
      chunks: saved.chunks,
    });
    if (!result.ok)
      throw new Error(
        result.failures.map((failure) => failure.message).join(' ')
      );
  };
  const stopping = useCatalogueLoadStop(
    () => query.rows()[0],
    sourceUpload.abortUpload
  );
  return {
    decision,
    connection,
    ready,
    ...sourceUpload,
    job: stopping.job,
    source,
    start,
    stop: stopping.stop,
  };
}

function useLoadSubscription(namespace: string, allowed: () => boolean) {
  const sync = useSyncEngineInstance();
  const [ready, setReady] = createSignal(false);
  const enabled = createMemo(allowed);
  createEffect(enabled, (on) => {
    setReady(false);
    if (!on) return;
    const held = sync.subscribeQueries([
      { name: CATALOGUE_LOAD_QUERY, params: { namespace } },
    ]);
    let alive = true;
    void held.ready.then((ok) => {
      if (alive) setReady(ok);
    });
    return () => {
      alive = false;
      held.unsubscribe();
    };
  });
  return ready;
}
