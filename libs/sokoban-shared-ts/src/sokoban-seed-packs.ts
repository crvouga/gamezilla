import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { sokobanBoxobanPacks, sokobanWarehousePacks } from './sokoban-catalog';
import { sokobanStarterPack } from './sokoban-starter-pack';

/**
 * Every pack the platform publishes for Sokoban, in the order the library
 * lists them. Written to the database by the pack seeder and delivered by the
 * sync engine: nothing in a client bundle imports this module.
 */
export const sokobanSeedPacks: readonly BundledPuzzlePack[] = [
  sokobanStarterPack,
  ...sokobanWarehousePacks,
  ...sokobanBoxobanPacks,
];
