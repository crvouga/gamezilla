import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';
import catalog from './numberlink-catalog.json';
import { type CatalogEntry, CatalogPuzzle } from './numberlink-catalog-puzzle';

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
