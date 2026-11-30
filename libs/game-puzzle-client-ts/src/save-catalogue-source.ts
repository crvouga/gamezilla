import type { SavedCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { useCatalogueSourceApi } from './catalogue-source-api';
import { CatalogueSourceRequestError } from './catalogue-source-api';
import { uploadCatalogueSource } from './upload-catalogue-source';

/** A stale first-file choice reuses the complete file another environment saved. */
export async function saveCatalogueSource(
  file: File,
  source: Pick<PuzzleCatalogueSource, 'name' | 'acceptsHeader'>,
  options: {
    uploadId: string;
    signal: AbortSignal;
    onProgress: (rows: number) => void;
    onFileProgress?: (fraction: number) => void;
  },
  api: ReturnType<typeof useCatalogueSourceApi>
): Promise<SavedCatalogueSource> {
  const existing = await api.read(options.signal);
  if (existing !== null) return existing;
  try {
    const chunks = await uploadCatalogueSource(
      file,
      source,
      options,
      api.upload
    );
    const result = await api.save(
      { id: options.uploadId, filename: file.name, chunks },
      options.signal
    );
    if (result === null)
      throw new Error(`The ${source.name} could not be saved.`);
    return result;
  } catch (error) {
    if (error instanceof CatalogueSourceRequestError && error.status === 409) {
      const saved = await api.read(options.signal);
      if (saved !== null) return saved;
    }
    throw error;
  }
}
