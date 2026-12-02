import type { SavedCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { useCatalogueSourceApi } from './catalogue-source-api';
import { saveCatalogueSource } from './save-catalogue-source';

function abortWhenCutOff(
  connection: ReturnType<typeof useSyncEngine>,
  uploading: () => boolean,
  abort: (reason: Error) => void,
  name: string
): void {
  createEffect(
    () => !connection.status().online && uploading(),
    (cutOff) => {
      if (cutOff)
        abort(
          new Error(`The ${name} could not finish saving without a connection.`)
        );
    }
  );
}

function requireUploadable(
  online: boolean,
  selected: File | null,
  name: string
): File {
  if (!online) throw new Error(`A connection is needed to save a ${name}.`);
  if (selected === null) throw new Error(`Choose a ${name} first.`);
  return selected;
}

function rethrowSaveFailure(signal: AbortSignal, error: unknown): never {
  if (
    signal.aborted &&
    signal.reason instanceof Error &&
    signal.reason.name !== 'AbortError'
  )
    throw signal.reason;
  if (signal.aborted)
    throw new Error(
      'Saving stopped. Any complete saved file remains available.'
    );
  throw error;
}

export function useCatalogueSourceUpload(
  source: PuzzleCatalogueSource,
  saved: (value: SavedCatalogueSource | null) => void
) {
  const connection = useSyncEngine();
  const createId = useCreateId();
  const upload = useCatalogueSourceApi(source);
  const [file, setFile] = createSignal<File | null>(null);
  const [uploading, setUploading] = createSignal(false);
  const [uploadedRows, setUploadedRows] = createSignal(0);
  const [uploadProgress, setUploadProgress] = createSignal(0);
  let controller: AbortController | undefined;
  const abort = (reason?: Error) => controller?.abort(reason);
  usePendingOperation(uploading, () => abort());
  abortWhenCutOff(connection, uploading, abort, source.name);
  onCleanup(() => abort());
  const save = async (): Promise<void> => {
    const selected = requireUploadable(
      connection.status().online,
      file(),
      source.name
    );
    if (uploading()) return;
    controller = new AbortController();
    const { signal } = controller;
    const uploadId = createId();
    setUploading(true);
    setUploadedRows(0);
    setUploadProgress(0);
    try {
      const value = await saveCatalogueSource(
        selected,
        source,
        {
          uploadId,
          signal,
          onProgress: setUploadedRows,
          onFileProgress: setUploadProgress,
        },
        upload
      );
      saved(value);
      setUploadProgress(1);
      setFile(null);
    } catch (error) {
      rethrowSaveFailure(signal, error);
    } finally {
      setUploading(false);
    }
  };
  return {
    file,
    setFile,
    uploading,
    uploadedRows,
    uploadProgress,
    save,
    abortUpload: () => controller?.abort(),
  };
}
