import type { LightCyclesRiderCount } from './light-cycles-config';
import type {
  LightCyclesCell,
  LightCyclesHeading,
} from './light-cycles-heading';

export type LightCyclesSpawn = LightCyclesCell & {
  readonly heading: LightCyclesHeading;
};

export function lightCyclesStarts(arena: {
  readonly width: number;
  readonly height: number;
}): readonly LightCyclesSpawn[] {
  const x = Math.max(0, Math.floor(arena.width / 4) - 1);
  const y = Math.max(0, Math.floor(arena.height / 4) - 1);
  const right = arena.width - 1 - x;
  const bottom = arena.height - 1 - y;
  return [
    { x, y, heading: 'right' },
    { x: right, y: bottom, heading: 'left' },
    { x: right, y, heading: 'down' },
    { x, y: bottom, heading: 'up' },
  ];
}

export function lightCyclesSpawn(
  arena: { readonly width: number; readonly height: number },
  count: LightCyclesRiderCount,
  seatIndex: number,
  round: number
): LightCyclesSpawn {
  const spawn = lightCyclesStarts(arena)[(seatIndex + round - 1) % count];
  if (spawn === undefined) throw new Error('unknown Light Cycles spawn');
  return spawn;
}
