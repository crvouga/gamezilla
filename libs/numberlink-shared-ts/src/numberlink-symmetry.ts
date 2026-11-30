import type { NumberlinkNotation } from './numberlink-notation';

/** The same board under each of the eight symmetries, relettered, has one key. */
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
      .sort((p, q) => p[0]!.y - q[0]!.y || p[0]!.x - q[0]!.x);
    return JSON.stringify([width, height, ends, notation.records]);
  });
  return keys.sort()[0]!;
}
