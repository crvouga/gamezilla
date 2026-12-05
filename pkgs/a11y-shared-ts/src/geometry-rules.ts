import type { NodeIndex } from './geometry-reach';
import {
  ancestorIds,
  clippedBy,
  isVisible,
  lostAxis,
  reachOf,
  visibleRect,
} from './geometry-reach';
import type {
  GeometryAxis,
  GeometryNode,
  GeometryRect,
  GeometrySnapshot,
} from './geometry-snapshot';
import { areaOf, GEOMETRY_TOLERANCE, intersect } from './geometry-snapshot';

export type GeometryRuleId =
  | 'page-scrolls-sideways'
  | 'content-unreachable'
  | 'control-unreachable'
  | 'text-silently-clipped'
  | 'control-obscured'
  | 'controls-overlap'
  | 'touch-target-too-small'
  | 'modal-without-exit';

export type GeometryViolation = {
  readonly rule: GeometryRuleId;
  readonly target: string;
  readonly detail: string;
};

const TOUCH_MINIMUM = 24;
const MIN_DRAWN = 2;
const SPILL_PIXELS = 2;
const OVERLAP_FLOOR = 16;
const OVERLAP_SHARE = 0.1;
const DENSE_GRID_CELLS = 100;
const SAME_SIZE_PIXELS = 1.5;

export type Audited = {
  readonly nodes: readonly GeometryNode[];
  readonly modal: GeometryNode | null;
};

function drawn(node: GeometryNode): boolean {
  return (
    node.shown && node.rect.width >= MIN_DRAWN && node.rect.height >= MIN_DRAWN
  );
}

function inside(node: GeometryNode, root: GeometryNode, index: NodeIndex) {
  return node.id === root.id || ancestorIds(node, index).has(root.id);
}

export function auditedNodes(
  snapshot: GeometrySnapshot,
  index: NodeIndex
): Audited {
  const present = snapshot.nodes.filter(drawn);
  const modal = present.filter((node) => node.modal).at(-1) ?? null;
  if (modal === null) return { nodes: present, modal };
  return {
    nodes: present.filter((node) => inside(node, modal, index)),
    modal,
  };
}

export function isControl(node: GeometryNode): boolean {
  return node.kind === 'control';
}

export function pageViolations(
  snapshot: GeometrySnapshot
): readonly GeometryViolation[] {
  const { overflowX, scrollWidth } = snapshot.page;
  const hides = overflowX === 'hidden' || overflowX === 'clip';
  const excess = scrollWidth - snapshot.viewport.width;
  if (hides || excess <= GEOMETRY_TOLERANCE) return [];
  return [
    {
      rule: 'page-scrolls-sideways',
      target: 'page',
      detail: `content is ${Math.round(excess)}px wider than the ${snapshot.viewport.width}px screen`,
    },
  ];
}

export function describeRect(rect: GeometryRect): string {
  return `${Math.round(rect.width)}x${Math.round(rect.height)} at ${Math.round(rect.x)},${Math.round(rect.y)}`;
}

function describeLoss(
  axis: GeometryAxis,
  node: GeometryNode,
  index: NodeIndex
): string {
  const side = axis === 'x' ? 'sideways' : 'vertically';
  const clip = clippedBy(node, index, axis);
  const cause =
    clip === null
      ? 'past the screen edge'
      : `inside ${clip.label} ${describeRect(clip.padding)}`;
  return `${describeRect(node.rect)} is cut off ${side} ${cause} with no way to scroll to it`;
}

function shortenedWithASign(
  node: GeometryNode,
  index: NodeIndex,
  axis: GeometryAxis
): boolean {
  if (node.kind !== 'text') return false;
  const clip = clippedBy(node, index, axis);
  return clip !== null && clip.textClip !== 'none';
}

export function reachViolations(
  audited: Audited,
  snapshot: GeometrySnapshot,
  index: NodeIndex
): readonly GeometryViolation[] {
  const out: GeometryViolation[] = [];
  for (const node of audited.nodes) {
    if (node.kind === 'other') continue;
    const axis = lostAxis(node, reachOf(node, snapshot, index));
    if (axis === null || shortenedWithASign(node, index, axis)) continue;
    out.push({
      rule: isControl(node) ? 'control-unreachable' : 'content-unreachable',
      target: node.label,
      detail: describeLoss(axis, node, index),
    });
  }
  return out;
}

function spills(node: GeometryNode): boolean {
  const clipsX = node.overflowX === 'hidden' || node.overflowX === 'clip';
  const clipsY = node.overflowY === 'hidden' || node.overflowY === 'clip';
  const wide = node.scrollWidth - node.padding.width > SPILL_PIXELS;
  const tall = node.scrollHeight - node.padding.height > SPILL_PIXELS;
  return (clipsX && wide) || (clipsY && tall);
}

export function clipViolations(audited: Audited): readonly GeometryViolation[] {
  return audited.nodes
    .filter((node) => node.kind !== 'other' && node.textClip === 'none')
    .filter((node) => !node.inline && spills(node))
    .map((node) => ({
      rule: 'text-silently-clipped',
      target: node.label,
      detail: `its content is ${Math.round(node.scrollWidth)}x${Math.round(node.scrollHeight)} inside a ${Math.round(node.padding.width)}x${Math.round(node.padding.height)} box that hides the rest without an ellipsis`,
    }));
}

function sameSize(first: GeometryNode, second: GeometryNode): boolean {
  return (
    Math.abs(first.rect.width - second.rect.width) <= SAME_SIZE_PIXELS &&
    Math.abs(first.rect.height - second.rect.height) <= SAME_SIZE_PIXELS
  );
}

function inDenseGrid(
  node: GeometryNode,
  small: readonly GeometryNode[]
): boolean {
  return (
    small.filter((other) => sameSize(node, other)).length >= DENSE_GRID_CELLS
  );
}

export function touchViolations(
  audited: Audited
): readonly GeometryViolation[] {
  const small = audited.nodes
    .filter(
      (node) =>
        isControl(node) && node.pressable && !node.disabled && !node.inline
    )
    .filter(
      (node) =>
        node.rect.width < TOUCH_MINIMUM || node.rect.height < TOUCH_MINIMUM
    );
  return small
    .filter((node) => !inDenseGrid(node, small))
    .map((node) => ({
      rule: 'touch-target-too-small',
      target: node.label,
      detail: `${Math.round(node.rect.width)}x${Math.round(node.rect.height)} is under ${TOUCH_MINIMUM}x${TOUCH_MINIMUM}`,
    }));
}

function overlapArea(first: GeometryRect, second: GeometryRect): number {
  return areaOf(intersect(first, second));
}

function related(
  first: GeometryNode,
  second: GeometryNode,
  index: NodeIndex
): boolean {
  return (
    ancestorIds(first, index).has(second.id) ||
    ancestorIds(second, index).has(first.id)
  );
}

type Placed = { readonly node: GeometryNode; readonly seen: GeometryRect };

function placeControls(
  audited: Audited,
  snapshot: GeometrySnapshot,
  index: NodeIndex
): readonly Placed[] {
  return audited.nodes
    .filter((node) => isControl(node) && node.pressable)
    .map((node) => ({ node, seen: visibleRect(node, snapshot, index) }))
    .filter((placed) => isVisible(placed.seen));
}

function panRoot(node: GeometryNode, index: NodeIndex): number | null {
  let next: number | null = node.pannable ? node.id : node.parent;
  for (let depth = 0; depth < 64 && next !== null; depth++) {
    const ancestor = index.get(next);
    if (ancestor?.pannable === true) return ancestor.id;
    next = ancestor?.parent ?? null;
  }
  return null;
}

function viewChrome(
  first: GeometryNode,
  second: GeometryNode,
  index: NodeIndex
) {
  const root = panRoot(first, index);
  return root !== null && root === panRoot(second, index);
}

function floatsOver(first: GeometryNode, second: GeometryNode): boolean {
  const above = first.layers.some((id) => !second.layers.includes(id));
  const below = second.layers.some((id) => !first.layers.includes(id));
  return above !== below;
}

function collides(first: Placed, second: Placed, index: NodeIndex): boolean {
  const chrome = first.node.viewControl !== second.node.viewControl;
  if (chrome && viewChrome(first.node, second.node, index)) return false;
  const shared = overlapArea(first.seen, second.seen);
  const smaller = Math.min(areaOf(first.seen), areaOf(second.seen));
  const heavy = shared > Math.max(OVERLAP_FLOOR, smaller * OVERLAP_SHARE);
  if (!heavy) return false;
  return (
    !related(first.node, second.node, index) &&
    !floatsOver(first.node, second.node)
  );
}

export function overlapViolations(
  audited: Audited,
  snapshot: GeometrySnapshot,
  index: NodeIndex
): readonly GeometryViolation[] {
  const placed = placeControls(audited, snapshot, index);
  const out: GeometryViolation[] = [];
  for (const [position, first] of placed.entries()) {
    for (const second of placed.slice(position + 1)) {
      if (!collides(first, second, index)) continue;
      out.push({
        rule: 'controls-overlap',
        target: first.node.label,
        detail: `overlaps ${second.node.label} (${describeRect(first.seen)} against ${describeRect(second.seen)})`,
      });
    }
  }
  return out;
}

export function modalViolations(
  audited: Audited,
  snapshot: GeometrySnapshot,
  index: NodeIndex
): readonly GeometryViolation[] {
  const { modal } = audited;
  if (modal === null || modal.waiting) return [];
  const exits = placeControls(audited, snapshot, index).filter(
    (placed) => placed.node.id !== modal.id && !placed.node.disabled
  );
  if (exits.length > 0) return [];
  return [
    {
      rule: 'modal-without-exit',
      target: modal.label,
      detail: 'the open dialog holds no visible control that can be pressed',
    },
  ];
}
