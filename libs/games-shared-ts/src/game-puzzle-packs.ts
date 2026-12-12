import { numberlinkSeedPacks } from '@libs/numberlink-shared-ts/numberlink-seed-packs';
import { sokobanSeedPacks } from '@libs/sokoban-shared-ts/sokoban-seed-packs';
import { wordTilesSeedPacks } from '@libs/word-tiles-shared-ts/word-tiles-seed-packs';
import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';

export const GAME_PUZZLE_PACKS: readonly {
  readonly gameId: string;
  readonly packs: readonly BundledPuzzlePack[];
}[] = [
  { gameId: 'numberlink', packs: numberlinkSeedPacks },
  { gameId: 'sokoban', packs: sokobanSeedPacks },
  { gameId: 'word-tiles', packs: wordTilesSeedPacks },
];
