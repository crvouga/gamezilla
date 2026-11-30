import { isKnightJump, squareCenter } from './geometry';
import type { BoardArrow, BoardOrientation, Square } from './types';

export type Point = { readonly x: number; readonly y: number };

export type ArrowGeometry = {
  readonly shaft: readonly Point[];
  readonly head: readonly [Point, Point, Point];
  readonly thickness: number;
};

export const ARROW_DEFAULT_THICKNESS_FRACTION = 0.14;
export const ARROW_DEFAULT_OPACITY = 0.85;
const ARROW_MIN_THICKNESS_PX = 3;

export function arrowThicknessPx(cellPx: number, fraction?: number): number {
  return Math.max(
    ARROW_MIN_THICKNESS_PX,
    cellPx * (fraction ?? ARROW_DEFAULT_THICKNESS_FRACTION)
  );
}

function headDimensions(thickness: number): {
  headLen: number;
  headHalfWidth: number;
} {
  return {
    headLen: Math.max(thickness * 2.4, 14),
    headHalfWidth: Math.max(thickness * 1.6, 9),
  };
}

export function knightCorner(a: Point, b: Point): Point {
  const verticalLeg = Math.abs(a.y - b.y) > Math.abs(a.x - b.x);
  return verticalLeg ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
}

function arrowHead(
  from: Point,
  to: Point,
  thickness: number
): { base: Point; head: [Point, Point, Point] } {
  const { headLen, headHalfWidth } = headDimensions(thickness);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const base = { x: to.x - ux * headLen, y: to.y - uy * headLen };
  const perpX = -uy;
  const perpY = ux;
  return {
    base,
    head: [
      to,
      { x: base.x + perpX * headHalfWidth, y: base.y + perpY * headHalfWidth },
      { x: base.x - perpX * headHalfWidth, y: base.y - perpY * headHalfWidth },
    ],
  };
}

export function arrowGeometry(args: {
  from: Square;
  to: Square;
  boardPx: number;
  orientation: BoardOrientation;
  thickness: number;
  knight?: boolean | undefined;
}): ArrowGeometry {
  const { from, to, boardPx, orientation, thickness } = args;
  const a = squareCenter(from, boardPx, orientation);
  const b = squareCenter(to, boardPx, orientation);
  const knight = args.knight ?? isKnightJump(from, to);
  if (knight) {
    const corner = knightCorner(a, b);
    const { base, head } = arrowHead(corner, b, thickness);
    return { shaft: [a, corner, base], head, thickness };
  }
  const { base, head } = arrowHead(a, b, thickness);
  return { shaft: [a, base], head, thickness };
}

export function boardArrowGeometry(
  arrow: BoardArrow,
  boardPx: number,
  orientation: BoardOrientation
): ArrowGeometry {
  return arrowGeometry({
    from: arrow.from,
    to: arrow.to,
    boardPx,
    orientation,
    thickness: arrowThicknessPx(boardPx / 8, arrow.thickness),
    knight: arrow.knight,
  });
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function arrowSvgPaths(g: ArrowGeometry): {
  shaftD: string;
  headD: string;
} {
  const shaftD = g.shaft
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`)
    .join(' ');
  const [tip, l, r] = g.head;
  const headD = `M${fmt(tip.x)} ${fmt(tip.y)} L${fmt(l.x)} ${fmt(l.y)} L${fmt(r.x)} ${fmt(r.y)} Z`;
  return { shaftD, headD };
}

export function arrowDashArray(thickness: number): readonly [number, number] {
  return [thickness * 1.6, thickness * 1.2];
}
