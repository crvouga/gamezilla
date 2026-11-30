import type {
  CatalogueLoadRow,
  CatalogueSourceOffer,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { createMemo } from 'solid-js';
import type {
  CatalogueLoad,
  CatalogueLoadClient,
  CatalogueLoadCopy,
  CatalogueLoadJob,
} from './catalogue-load-client';
import { useCatalogueLoadJob } from './use-catalogue-load-job';

const JOB_STATUSES = ['adding', 'finished', 'failed', 'stopped'] as const;

/** The load row as the loader shows it; none for an unknown status. */
function loadJob(row: CatalogueLoadRow): CatalogueLoadJob | null {
  const status = JOB_STATUSES.find((known) => known === row.status);
  if (status === undefined) return null;
  return {
    status,
    source: row.cursor,
    progress:
      row.total_chunks > 0 ? row.completed_chunks / row.total_chunks : 0,
    processed: row.processed_rows,
    added: row.inserted_rows,
    updated: row.updated_rows,
    broken: row.failed_rows,
    duplicates: row.duplicate_rows,
    error: row.error,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at,
  };
}

function useCatalogueLoad(offer: CatalogueSourceOffer): CatalogueLoad {
  const state = useCatalogueLoadJob(offer);
  const job = createMemo(() => {
    const row = state.job();
    return row === undefined ? null : loadJob(row);
  });
  const upload = createMemo(() =>
    state.uploading()
      ? { progress: state.uploadProgress(), puzzles: state.uploadedRows() }
      : null
  );
  const source = createMemo(() => ({
    known: state.source.known(),
    checking: state.source.loading(),
    error: state.source.error()?.message ?? null,
    filename: state.source.source()?.filename ?? null,
  }));
  return {
    decision: state.decision,
    online: () => state.connection.status().online,
    ready: state.ready,
    pool: () => state.job()?.pool_rows ?? null,
    job,
    source,
    chosenFile: state.file,
    upload,
    selectFile: state.setFile,
    save: state.save,
    recheck: state.source.reload,
    start: state.start,
    stop: state.stop,
  };
}

/**
 * The loader of one game's catalogue file: the platform's load of the file
 * the game names (`PuzzlesCapability.source`), in the game's words.
 */
export function catalogueLoadClient(
  offer: CatalogueSourceOffer,
  copy: CatalogueLoadCopy
): CatalogueLoadClient {
  return { useLoad: () => useCatalogueLoad(offer), copy };
}
