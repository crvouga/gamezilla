import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { numberlinkShippedPacks } from './numberlink-catalog';

/**
 * Every pack the platform publishes for Numberlink, in the order the library
 * lists them. Written to the database by the pack seeder and delivered by the
 * sync engine: nothing in a client bundle imports this module.
 */
export const numberlinkSeedPacks: readonly BundledPuzzlePack[] =
  numberlinkShippedPacks;
