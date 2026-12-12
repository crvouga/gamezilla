import type { TrailHeading } from './types';

export type TrailShape = { readonly d: string; readonly count: number };

const OWNERS = 4;

function owner(code: number): number {
  const index = code - 48;
  return index >= 0 && index < OWNERS ? index : -1;
}

export function trailShapes(
  cells: string,
  width: number,
  height: number
): readonly TrailShape[] {
  type Run = {
    x: number;
    y: number;
    end: number;
    bottom: number;
    rider: number;
  };
  const parts: Run[][] = [[], [], [], []];
  const columns: Run[] = [];
  function appendSpan(rider: number, x: number, end: number, y: number) {
    const prior = columns[x];
    if (prior?.bottom === y && prior.end === end && prior.rider === rider) {
      prior.bottom++;
      return;
    }
    const run = { x, y, end, bottom: y + 1, rider };
    columns[x] = run;
    parts[rider]?.push(run);
  }
  const counts = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    let start = 0;
    let current = -1;
    for (let x = 0; x <= width; x++) {
      const next = x < width ? owner(cells.charCodeAt(y * width + x)) : -1;
      if (next >= 0) counts[next] = (counts[next] ?? 0) + 1;
      if (next === current) continue;
      if (current >= 0) appendSpan(current, start, x, y);
      start = x;
      current = next;
    }
  }
  return parts.map((part, index) => ({
    d: part
      .map(
        ({ x, y, end, bottom }) =>
          `M${x} ${y}h${end - x}v${bottom - y}h${x - end}z`
      )
      .join(''),
    count: counts[index] ?? 0,
  }));
}

const ROTATION: Readonly<Record<TrailHeading, number>> = {
  up: 0,
  right: 90,
  down: 180,
  left: 270,
};

export function headingRotation(heading: TrailHeading): number {
  return ROTATION[heading];
}

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

export function followAxis(cell: number, extent: number, previous?: number) {
  const visible = extent / FOLLOW_ZOOM;
  const centred = cell - visible / 2;
  const origin =
    previous === undefined
      ? centred
      : Math.max(centred - 2, Math.min(centred + 2, previous));
  return clamp(origin, extent - visible);
}

export const FOLLOW_ZOOM = 1.65;
