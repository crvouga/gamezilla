import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';
import catalog from './numberlink-catalog.json';
import { type CatalogEntry, CatalogPuzzle } from './numberlink-catalog-puzzle';
import tsunagiCatalog from './numberlink-tsunagi-catalog.json';

type CatalogPack = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly puzzles: readonly CatalogEntry[];
};

function packOf(pack: CatalogPack): BundledPuzzlePack {
  return {
    id: pack.id,
    title: pack.title,
    description: pack.description,
    puzzles: pack.puzzles.map((entry) => new CatalogPuzzle(pack, entry)),
  };
}

export const numberlinkCatalogSource: {
  readonly format: number;
  readonly packs: readonly CatalogPack[];
} = catalog;

export const numberlinkCatalogPacks: readonly BundledPuzzlePack[] =
  catalog.packs.map(packOf);

/** The imported file as it ships, with the pinned source it was built from. */
export const numberlinkImportedSource: typeof tsunagiCatalog = tsunagiCatalog;

/**
 * Boards imported from the pinned Tsunagi collection, built by
 * `bun run import:tsunagi` (see `docs/NUMBERLINK_SOURCES.md`), one pack per
 * board size. They follow the first-party packs and never repeat one.
 */
export const numberlinkImportedPacks: readonly BundledPuzzlePack[] =
  tsunagiCatalog.packs.map(packOf);

/** Every pack the game ships: the first-party packs, then the imported ones. */
export const numberlinkShippedPacks: readonly BundledPuzzlePack[] = [
  ...numberlinkCatalogPacks,
  ...numberlinkImportedPacks,
];
