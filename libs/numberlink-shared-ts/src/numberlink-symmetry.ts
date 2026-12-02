import { present } from '@pkgs/assert-root-shared-ts/present';
import type { NumberlinkNotation } from './numberlink-notation';

export function numberlinkSymmetryKey(notation: NumberlinkNotation): string {
  const keys = Array.from({ length: 8 }, (_, turn) => {
    const swap = turn >= 4;
    const width = swap ? notation.height : notation.width;
    const height = swap ? notation.width : notation.height;
    const move = ({ x, y }: { x: number; y: number }) => {
      const [a, b] = swap ? [y, x] : [x, y];
      return {
        x: turn & 1 ? width - 1 - a : a,
        y: turn & 2 ? height - 1 - b : b,
      };
    };
    const ends = notation.pairs
      .map((pair) =>
        pair.endpoints.map(move).sort((p, q) => p.y - q.y || p.x - q.x)
      )
      .sort(
        (p, q) =>
          present(p[0], 'p[0]').y - present(q[0], 'q[0]').y ||
          present(p[0], 'p[0]').x - present(q[0], 'q[0]').x
      );
    return JSON.stringify([width, height, ends, notation.records]);
  });
  return present(keys.sort()[0], 'keys.sort()[0]');
}
