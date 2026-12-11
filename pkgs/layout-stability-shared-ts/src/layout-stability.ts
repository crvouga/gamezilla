export const LAYOUT_STABILITY_GLOBAL = '__layoutStability';
export const LAYOUT_STABILITY_BINDING = '__reportLayoutStability';

export type LayoutRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type LayoutShiftSource = {
  readonly element: string;
  readonly previous: LayoutRect;
  readonly current: LayoutRect;
};

export type LayoutShiftViolation = {
  readonly value: number;
  readonly atMs: number;
  readonly url: string;
  readonly state: string;
  readonly trigger: string | null;
  readonly sources: readonly LayoutShiftSource[];
};

export type LayoutStabilityReading =
  | {
      readonly status: 'unmeasured';
      readonly documentId: string;
      readonly reason: string;
    }
  | {
      readonly status: 'measured';
      readonly documentId: string;
      readonly cumulative: number;
      readonly shifts: number;
      readonly violations: readonly LayoutShiftViolation[];
    };

export type LayoutStabilityMonitor = {
  readonly read: () => LayoutStabilityReading;
  readonly subscribe: (
    listener: (violation: LayoutShiftViolation) => void
  ) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isLayoutRect(value: unknown): value is LayoutRect {
  return (
    isRecord(value) &&
    ['x', 'y', 'width', 'height'].every((key) => isFiniteNumber(value[key]))
  );
}

function isLayoutShiftSource(value: unknown): value is LayoutShiftSource {
  return (
    isRecord(value) &&
    typeof value['element'] === 'string' &&
    isLayoutRect(value['previous']) &&
    isLayoutRect(value['current'])
  );
}

export function isLayoutShiftViolation(
  value: unknown
): value is LayoutShiftViolation {
  return (
    isRecord(value) &&
    isFiniteNumber(value['value']) &&
    value['value'] > 0 &&
    isFiniteNumber(value['atMs']) &&
    typeof value['url'] === 'string' &&
    typeof value['state'] === 'string' &&
    (value['trigger'] === null || typeof value['trigger'] === 'string') &&
    Array.isArray(value['sources']) &&
    value['sources'].every(isLayoutShiftSource)
  );
}

function isMeasuredReading(value: Record<string, unknown>): boolean {
  return (
    isFiniteNumber(value['cumulative']) &&
    value['cumulative'] >= 0 &&
    isFiniteNumber(value['shifts']) &&
    value['shifts'] >= 0 &&
    Array.isArray(value['violations']) &&
    value['violations'].every(isLayoutShiftViolation)
  );
}

export function isLayoutStabilityReading(
  value: unknown
): value is LayoutStabilityReading {
  if (!isRecord(value) || typeof value['documentId'] !== 'string') return false;
  if (value['status'] === 'unmeasured')
    return typeof value['reason'] === 'string';
  return value['status'] === 'measured' && isMeasuredReading(value);
}

function rectText(rect: LayoutRect): string {
  return `${rect.x},${rect.y} ${rect.width}x${rect.height}`;
}

export function describeLayoutShift(shift: LayoutShiftViolation): string {
  const moved = shift.sources.map(
    (source) =>
      `    ${source.element}: ${rectText(source.previous)} -> ${rectText(source.current)}`
  );
  return [
    `  layout shift ${String(shift.value)} at ${String(Math.round(shift.atMs))} ms on ${shift.url}`,
    `    state: ${shift.state}; last event: ${shift.trigger ?? 'none'}`,
    ...moved,
  ].join('\n');
}

export class LayoutStabilityError extends Error {
  override readonly name = 'LayoutStabilityError';

  constructor(problems: readonly string[]) {
    super(
      `Layout must never shift (CLS is exactly 0), and every document must be measured:\n${problems.join('\n')}`
    );
  }
}

export function isLayoutStabilityError(error: unknown): error is Error {
  return error instanceof Error && error.name === 'LayoutStabilityError';
}

export function layoutStabilityProblems(
  readings: readonly LayoutStabilityReading[]
): readonly string[] {
  return readings.flatMap((reading) => {
    if (reading.status === 'unmeasured')
      return [`  not measured: ${reading.reason}`];
    const described = reading.violations.map(describeLayoutShift);
    const dropped = reading.shifts - reading.violations.length;
    return dropped > 0
      ? [...described, `  and ${String(dropped)} more layout shifts`]
      : described;
  });
}
