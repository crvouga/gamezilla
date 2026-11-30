import { toDisplayFileRank } from '@pkgs/chess-board-core-shared-ts/geometry';
import type {
  BoardOrientation,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';

export type BoardBox = {
  readonly left: number;
  readonly top: number;
  readonly size: number;
};

export type BoardPoint = {
  readonly x: number;
  readonly y: number;
};

export function measureBoardBox(
  node: HTMLElement,
  fallbackPx: number
): BoardBox {
  const rect = node.getBoundingClientRect();
  const cssWidth = Number.parseFloat(
    node.ownerDocument.defaultView?.getComputedStyle(node).width ?? ''
  );
  const width =
    Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : fallbackPx;
  const scale = width > 0 ? rect.width / width : 1;
  const borderX = node.clientLeft * scale;
  const borderY = node.clientTop * scale;
  const inner = rect.width - 2 * borderX;
  return {
    left: rect.left + borderX,
    top: rect.top + borderY,
    size: Number.isFinite(inner) && inner > 0 ? inner : 0,
  };
}

export type BoardBoxCache = {
  readonly get: (node: HTMLElement, fallbackPx: number) => BoardBox;
  readonly clear: () => void;
};

export function createBoardBoxCache(): BoardBoxCache {
  let cached: BoardBox | null = null;
  let win: Window | null = null;
  const stale = (): void => {
    cached = null;
  };
  const unwatch = (): void => {
    win?.removeEventListener('scroll', stale, true);
    win?.removeEventListener('resize', stale);
    win = null;
  };
  return {
    get(node, fallbackPx) {
      if (cached !== null) return cached;
      cached = measureBoardBox(node, fallbackPx);
      if (win === null) {
        win = node.ownerDocument.defaultView;
        win?.addEventListener('scroll', stale, {
          capture: true,
          passive: true,
        });
        win?.addEventListener('resize', stale, { passive: true });
      }
      return cached;
    },
    clear() {
      cached = null;
      unwatch();
    },
  };
}

export function toBoardPoint(
  box: BoardBox,
  event: { readonly clientX: number; readonly clientY: number }
): BoardPoint {
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

export function cellAt(
  box: BoardBox,
  point: BoardPoint
): { col: number; row: number } | null {
  if (!Number.isFinite(box.size) || box.size <= 0) return null;
  const { x, y } = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0 || x >= box.size || y >= box.size) return null;
  const cell = box.size / 8;
  return { col: Math.floor(x / cell), row: Math.floor(y / cell) };
}

export function squareAt(
  box: BoardBox,
  point: BoardPoint,
  orientation: BoardOrientation
): Square | null {
  const cell = cellAt(box, point);
  if (cell === null) return null;
  const { file, rank } = toDisplayFileRank(orientation, cell.row, cell.col);
  return `${String.fromCharCode(97 + file)}${String.fromCharCode(49 + rank)}` as Square;
}
