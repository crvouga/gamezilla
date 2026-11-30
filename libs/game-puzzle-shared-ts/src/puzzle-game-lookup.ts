import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { PuzzlePlayAttr } from './play-attr';
import type { PuzzleGame } from './puzzle-setup';

export type PuzzleGameLookup = (
  position: string
) => PuzzleGame | null | 'unoffered';

export function gameInPlay(
  state: RoomState,
  lookup: PuzzleGameLookup
): PuzzleGame | null {
  const game = lookup(PuzzlePlayAttr.position.from(state));
  return game === 'unoffered' ? null : game;
}
