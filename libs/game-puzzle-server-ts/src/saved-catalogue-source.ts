import {
  catalogueSourceFilePrefix,
  catalogueSourcePartKey,
  type SavedCatalogueSource,
  savedCatalogueSourceKey,
  savedCatalogueSourceSchema,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { readUtf8, writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';

/**
 * One game's catalogue file in shared storage, which every environment
 * loads from. It is published only after all its bounded CSV parts arrived,
 * and the first file published stays.
 */
export class SavedCatalogueSourceStore {
  constructor(
    private readonly store: ObjectStore,
    private readonly source: Pick<PuzzleCatalogueSource, 'key' | 'name'>
  ) {}

  async read(): Promise<SavedCatalogueSource | null> {
    const value = await readUtf8(
      this.store,
      savedCatalogueSourceKey(this.source.key)
    );
    return value === null
      ? null
      : savedCatalogueSourceSchema.parse(JSON.parse(value));
  }

  async save(input: SavedCatalogueSource): Promise<SavedCatalogueSource> {
    const saved = savedCatalogueSourceSchema.parse(input);
    const existing = await this.read();
    if (existing !== null) return existing;
    const parts = new Set(
      await this.store.listKeys(
        catalogueSourceFilePrefix(this.source.key, saved.id)
      )
    );
    for (let part = 0; part < saved.chunks; part += 1) {
      if (!parts.has(catalogueSourcePartKey(this.source.key, saved.id, part)))
        throw new Error(
          `The ${this.source.name} upload is incomplete. Choose the file again.`
        );
    }
    // Every version remains immutable. A loading environment pins its part path,
    // so simultaneous first uploads cannot change the bytes of an ongoing load.
    await writeUtf8(
      this.store,
      savedCatalogueSourceKey(this.source.key),
      JSON.stringify(saved),
      'application/json'
    );
    return saved;
  }
}
