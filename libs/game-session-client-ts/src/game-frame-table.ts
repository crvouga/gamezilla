import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export type FrameTable = {
  readonly near: GameSide | null;
  readonly others: readonly GameSide[];
  readonly shape: 'strip' | 'rail' | 'none';
};

export function frameTable(
  sides: readonly GameSide[],
  viewer: GameSide | null
): FrameTable {
  if (sides.length < 2) return { near: null, others: [], shape: 'none' };
  const near =
    viewer !== null && sides.includes(viewer)
      ? viewer
      : present(sides[0], 'sides[0]');
  const others = sides.filter((side) => side !== near);
  return { near, others, shape: others.length === 1 ? 'strip' : 'rail' };
}

export function sameTable(a: FrameTable, b: FrameTable): boolean {
  return (
    a.near === b.near &&
    a.shape === b.shape &&
    a.others.length === b.others.length &&
    a.others.every((side, index) => b.others[index] === side)
  );
}
