import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { sokobanBoxobanPacks, sokobanWarehousePacks } from './sokoban-catalog';
import { sokobanStarterPack } from './sokoban-starter-pack';

export const sokobanSeedPacks: readonly BundledPuzzlePack[] = [
  sokobanStarterPack,
  ...sokobanWarehousePacks,
  ...sokobanBoxobanPacks,
];
