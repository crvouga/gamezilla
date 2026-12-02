import type {
  GeometryAxis,
  GeometryNode,
  GeometryRect,
  GeometrySnapshot,
} from './geometry-snapshot';
import {
  areaOf,
  clipsAxis,
  GEOMETRY_TOLERANCE,
  lengthOf,
  scrollsAxis,
  startOf,
} from './geometry-snapshot';

const MAX_CHAIN_DEPTH = 64;
const AXES: readonly GeometryAxis[] = ['x', 'y'];
const KEPT_ENOUGH = 0.9;
const LOST_PIXELS = 2;

export type NodeIndex = ReadonlyMap<number, GeometryNode>;

type Span = {
  readonly start: number;
  readonly end: number;
  readonly kept: number;
};

export type Reach = {
  readonly x: number;
  readonly y: number;
};

export function indexNodes(nodes: readonly GeometryNode[]): NodeIndex {
  return new Map(nodes.map((node) => [node.id, node]));
}

export function clipChain(
  node: GeometryNode,
  index: NodeIndex
): readonly GeometryNode[] {
  const chain: GeometryNode[] = [];
  let next = node.block;
  for (let depth = 0; depth < MAX_CHAIN_DEPTH && next !== null; depth++) {
    const ancestor = index.get(next);
    if (ancestor === undefined) break;
    chain.push(ancestor);
    next = ancestor.block;
  }
  return chain;
}

export function ancestorIds(
  node: GeometryNode,
  index: NodeIndex
): ReadonlySet<number> {
  const ids = new Set<number>();
  let next = node.parent;
  for (let depth = 0; depth < MAX_CHAIN_DEPTH && next !== null; depth++) {
    ids.add(next);
    next = index.get(next)?.parent ?? null;
  }
  return ids;
}

function holdWithin(span: Span, frameStart: number, frameEnd: number): Span {
  const start = Math.max(span.start, frameStart);
  const end = Math.min(span.end, frameEnd);
  const total = span.end - span.start;
  const share = total <= 0 ? 1 : Math.max(0, end - start) / total;
  return { start, end: Math.max(start, end), kept: span.kept * share };
}

function stepThrough(span: Span, clip: GeometryNode, axis: GeometryAxis): Span {
  if (!clipsAxis(clip, axis)) return span;
  const frameStart = startOf(clip.padding, axis);
  const frameLength = lengthOf(clip.padding, axis);
  if (!scrollsAxis(clip, axis)) {
    return holdWithin(span, frameStart, frameStart + frameLength);
  }
  const length = Math.min(span.end - span.start, frameLength);
  return { start: frameStart, end: frameStart + length, kept: span.kept };
}

export function pageScrollsY(snapshot: GeometrySnapshot): boolean {
  const { overflowY, scrollHeight } = snapshot.page;
  if (overflowY === 'hidden' || overflowY === 'clip') return false;
  return scrollHeight > snapshot.viewport.height + GEOMETRY_TOLERANCE;
}

function axisKept(
  node: GeometryNode,
  snapshot: GeometrySnapshot,
  index: NodeIndex,
  axis: GeometryAxis
): number {
  const start = startOf(node.rect, axis);
  let span: Span = { start, end: start + lengthOf(node.rect, axis), kept: 1 };
  for (const clip of clipChain(node, index)) {
    span = stepThrough(span, clip, axis);
  }
  const reachesByScrolling =
    axis === 'y' && !node.fixed && pageScrollsY(snapshot);
  if (reachesByScrolling) return span.kept;
  const size =
    axis === 'x' ? snapshot.viewport.width : snapshot.viewport.height;
  return holdWithin(span, 0, size).kept;
}

export function clippedBy(
  node: GeometryNode,
  index: NodeIndex,
  axis: GeometryAxis
): GeometryNode | null {
  const start = startOf(node.rect, axis);
  let span: Span = { start, end: start + lengthOf(node.rect, axis), kept: 1 };
  for (const clip of clipChain(node, index)) {
    span = stepThrough(span, clip, axis);
    if (span.kept < KEPT_ENOUGH) return clip;
  }
  return null;
}

export function reachOf(
  node: GeometryNode,
  snapshot: GeometrySnapshot,
  index: NodeIndex
): Reach {
  return {
    x: axisKept(node, snapshot, index, 'x'),
    y: axisKept(node, snapshot, index, 'y'),
  };
}

export function lostAxis(
  node: GeometryNode,
  reach: Reach
): GeometryAxis | null {
  const lostWidth = node.rect.width * (1 - reach.x);
  const lostHeight = node.rect.height * (1 - reach.y);
  if (reach.x < KEPT_ENOUGH && lostWidth > LOST_PIXELS) return 'x';
  if (reach.y < KEPT_ENOUGH && lostHeight > LOST_PIXELS) return 'y';
  return null;
}

function clampAxis(
  rect: GeometryRect,
  frame: GeometryRect,
  axis: GeometryAxis
): GeometryRect {
  const start = Math.max(startOf(rect, axis), startOf(frame, axis));
  const end = Math.min(
    startOf(rect, axis) + lengthOf(rect, axis),
    startOf(frame, axis) + lengthOf(frame, axis)
  );
  const length = Math.max(0, end - start);
  return axis === 'x'
    ? { ...rect, x: start, width: length }
    : { ...rect, y: start, height: length };
}

export function visibleRect(
  node: GeometryNode,
  snapshot: GeometrySnapshot,
  index: NodeIndex
): GeometryRect {
  let rect = node.rect;
  const viewport = {
    x: 0,
    y: 0,
    width: snapshot.viewport.width,
    height: snapshot.viewport.height,
  };
  rect = clampAxis(clampAxis(rect, viewport, 'x'), viewport, 'y');
  for (const clip of clipChain(node, index)) {
    for (const axis of AXES) {
      if (clipsAxis(clip, axis)) rect = clampAxis(rect, clip.padding, axis);
    }
  }
  return rect;
}

export function isVisible(rect: GeometryRect): boolean {
  return areaOf(rect) > 0;
}
