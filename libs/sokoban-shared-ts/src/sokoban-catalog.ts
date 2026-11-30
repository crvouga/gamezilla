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

export const sokobanBoxobanSource: typeof boxoban = boxoban;

export const sokobanBoxobanPacks: readonly BundledPuzzlePack[] =
  boxoban.packs.map(packOf);
