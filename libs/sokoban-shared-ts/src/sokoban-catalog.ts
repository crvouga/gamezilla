import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';
import boxoban from './catalog/boxoban.json';
import warehouses from './catalog/warehouses.json';

type CatalogPack = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly puzzles: readonly {
    readonly id: string;
    readonly title: string;
    readonly board: string;
    readonly solution: string;
  }[];
};

function packOf(pack: CatalogPack): BundledPuzzlePack {
  return {
    id: pack.id,
    title: pack.title,
    description: pack.description,
    puzzles: pack.puzzles.map((puzzle) => ({
      id: puzzle.id,
      title: puzzle.title,
      description: '',
      difficulty: pack.difficulty,
      definition: puzzle.board,
      witness: [...puzzle.solution],
    })),
  };
}

export const sokobanWarehousePacks: readonly BundledPuzzlePack[] =
  warehouses.map(packOf);

/** The imported file as it ships, with the pinned source it was built from. */
export const sokobanBoxobanSource: typeof boxoban = boxoban;

/**
 * Levels imported from the pinned Boxoban collection, built by
 * `bun run import:boxoban` (see `docs/SOKOBAN_SOURCES.md`). They follow the
 * first-party warehouses and never repeat one.
 */
export const sokobanBoxobanPacks: readonly BundledPuzzlePack[] =
  boxoban.packs.map(packOf);
