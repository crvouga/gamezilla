export type GeometryRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type GeometryOverflow =
  | 'visible'
  | 'hidden'
  | 'clip'
  | 'auto'
  | 'scroll';

export type GeometryKind = 'control' | 'text' | 'other';

export type GeometryTextClip = 'none' | 'ellipsis' | 'clamp' | 'field';

export type GeometryNode = {
  readonly id: number;
  readonly parent: number | null;
  readonly block: number | null;
  readonly label: string;
  readonly kind: GeometryKind;
  readonly rect: GeometryRect;
  readonly padding: GeometryRect;
  readonly scrollWidth: number;
  readonly scrollHeight: number;
  readonly overflowX: GeometryOverflow;
  readonly overflowY: GeometryOverflow;
  readonly textClip: GeometryTextClip;
  readonly fixed: boolean;
  readonly inline: boolean;
  readonly disabled: boolean;
  readonly pressable: boolean;
  readonly pannable: boolean;
  readonly viewControl: boolean;
  readonly layers: readonly number[];
  readonly modal: boolean;
  readonly waiting: boolean;
  readonly shown: boolean;
};

export type GeometryPage = {
  readonly overflowX: GeometryOverflow;
  readonly overflowY: GeometryOverflow;
  readonly scrollWidth: number;
  readonly scrollHeight: number;
};

export type GeometrySnapshot = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly page: GeometryPage;
  readonly nodes: readonly GeometryNode[];
};

export type GeometryAxis = 'x' | 'y';

export const GEOMETRY_TOLERANCE = 1;

const CLIPPING: ReadonlySet<GeometryOverflow> = new Set<GeometryOverflow>([
  'hidden',
  'clip',
  'auto',
  'scroll',
]);
const SCROLLABLE: ReadonlySet<GeometryOverflow> = new Set<GeometryOverflow>([
  'auto',
  'scroll',
]);

export function overflowOf(
  node: Pick<GeometryNode, 'overflowX' | 'overflowY'>,
  axis: GeometryAxis
): GeometryOverflow {
  return axis === 'x' ? node.overflowX : node.overflowY;
}

export function clipsAxis(node: GeometryNode, axis: GeometryAxis): boolean {
  return CLIPPING.has(overflowOf(node, axis));
}

export function scrollsAxis(node: GeometryNode, axis: GeometryAxis): boolean {
  if (node.pannable) return true;
  if (!SCROLLABLE.has(overflowOf(node, axis))) return false;
  const content = axis === 'x' ? node.scrollWidth : node.scrollHeight;
  const frame = axis === 'x' ? node.padding.width : node.padding.height;
  return content > frame + GEOMETRY_TOLERANCE;
}

export function startOf(rect: GeometryRect, axis: GeometryAxis): number {
  return axis === 'x' ? rect.x : rect.y;
}

export function lengthOf(rect: GeometryRect, axis: GeometryAxis): number {
  return axis === 'x' ? rect.width : rect.height;
}

export function areaOf(rect: GeometryRect): number {
  return Math.max(0, rect.width) * Math.max(0, rect.height);
}

export function intersect(
  first: GeometryRect,
  second: GeometryRect
): GeometryRect {
  const left = Math.max(first.x, second.x);
  const top = Math.max(first.y, second.y);
  const right = Math.min(first.x + first.width, second.x + second.width);
  const bottom = Math.min(first.y + first.height, second.y + second.height);
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}
