import { numberlinkSeedPacks } from '@libs/numberlink-shared-ts/numberlink-seed-packs';
import { sokobanSeedPacks } from '@libs/sokoban-shared-ts/sokoban-seed-packs';
import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';

/**
 * The packs the platform publishes for each game, written to the database by
 * `seed:puzzle-packs` and never shipped in a client bundle: only the seeder
 * imports this module, so the catalogs stay out of every client graph.
 */
export const GAME_PUZZLE_PACKS: readonly {
  readonly gameId: string;
  readonly packs: readonly BundledPuzzlePack[];
}[] = [
  { gameId: 'numberlink', packs: numberlinkSeedPacks },
  { gameId: 'sokoban', packs: sokobanSeedPacks },
];
