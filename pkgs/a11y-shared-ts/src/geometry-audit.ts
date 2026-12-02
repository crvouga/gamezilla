import { indexNodes, isVisible, visibleRect } from './geometry-reach';
import type { GeometryViolation } from './geometry-rules';
import {
  auditedNodes,
  clipViolations,
  describeRect,
  isControl,
  modalViolations,
  overlapViolations,
  pageViolations,
  reachViolations,
  touchViolations,
} from './geometry-rules';
import type { GeometrySnapshot } from './geometry-snapshot';

export type { GeometryRuleId, GeometryViolation } from './geometry-rules';

export type ProbePoint = {
  readonly id: number;
  readonly x: number;
  readonly y: number;
};

const FOREIGN_PREFIX = 'other:';
const MIN_PROBED_SIDE = 4;
const FOREIGN_MAJORITY = 3;
const PROBE_SHARES: readonly (readonly [number, number])[] = [
  [0.5, 0.5],
  [0.25, 0.5],
  [0.75, 0.5],
  [0.5, 0.25],
  [0.5, 0.75],
];

export function geometryViolations(
  snapshot: GeometrySnapshot
): readonly GeometryViolation[] {
  const index = indexNodes(snapshot.nodes);
  const audited = auditedNodes(snapshot, index);
  return [
    ...pageViolations(snapshot),
    ...reachViolations(audited, snapshot, index),
    ...clipViolations(audited),
    ...touchViolations(audited),
    ...overlapViolations(audited, snapshot, index),
    ...modalViolations(audited, snapshot, index),
  ];
}

export function probePoints(snapshot: GeometrySnapshot): readonly ProbePoint[] {
  const index = indexNodes(snapshot.nodes);
  const audited = auditedNodes(snapshot, index);
  return audited.nodes
    .filter((node) => isControl(node) && node.pressable && !node.disabled)
    .flatMap((node) => {
      const seen = visibleRect(node, snapshot, index);
      const probed =
        isVisible(seen) &&
        seen.width >= MIN_PROBED_SIDE &&
        seen.height >= MIN_PROBED_SIDE;
      if (!probed) return [];
      return PROBE_SHARES.map(([across, down]) => ({
        id: node.id,
        x: seen.x + seen.width * across,
        y: seen.y + seen.height * down,
      }));
    });
}

export function obstructionViolations(
  snapshot: GeometrySnapshot,
  points: readonly ProbePoint[],
  results: readonly string[]
): readonly GeometryViolation[] {
  const placed = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const foreign = new Map<number, string[]>();
  for (const [position, point] of points.entries()) {
    const result = results[position] ?? '';
    if (!result.startsWith(FOREIGN_PREFIX)) continue;
    const covers = foreign.get(point.id) ?? [];
    covers.push(result.slice(FOREIGN_PREFIX.length));
    foreign.set(point.id, covers);
  }
  return [...foreign.entries()]
    .filter(([, covers]) => covers.length >= FOREIGN_MAJORITY)
    .map(([id, covers]) => ({
      rule: 'control-obscured',
      target: placed.get(id)?.label ?? `#${id}`,
      detail: `covered by ${covers[0] ?? 'another element'}, the control is ${describeRect(placed.get(id)?.rect ?? { x: 0, y: 0, width: 0, height: 0 })}`,
    }));
}

export function formatGeometryViolation(violation: GeometryViolation): string {
  return `${violation.rule}: ${violation.target} — ${violation.detail}`;
}
