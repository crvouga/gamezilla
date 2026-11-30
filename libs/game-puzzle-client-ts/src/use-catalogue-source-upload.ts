import type { SavedCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { useCatalogueSourceApi } from './catalogue-source-api';
import { saveCatalogueSource } from './save-catalogue-source';

/** Choosing a catalogue file on this device and saving it as the shared one. */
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
  usePendingOperation(uploading, () => controller?.abort());
  createEffect(
    () => !connection.status().online && uploading(),
    (cutOff) => {
      if (cutOff)
        controller?.abort(
          new Error(
            `The ${source.name} could not finish saving without a connection.`
          )
        );
    }
  );
  onCleanup(() => controller?.abort());
  const save = async (): Promise<void> => {
    if (!connection.status().online)
      throw new Error(`A connection is needed to save a ${source.name}.`);
    const selected = file();
    if (selected === null) throw new Error(`Choose a ${source.name} first.`);
    if (uploading()) return;
    controller = new AbortController();
    const signal = controller.signal;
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
