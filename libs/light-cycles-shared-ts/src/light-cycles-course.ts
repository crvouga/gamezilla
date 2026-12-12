import { LIGHT_CYCLES_CONFIG } from './light-cycles-config';
import type { LightCyclesCell } from './light-cycles-heading';

export type Course = {
  readonly circuit?: true | undefined;
  readonly gates?: true | undefined;
  readonly overtime?: true | undefined;
};
type Arena = Course & {
  readonly width: number;
  readonly height: number;
  readonly round?: number;
};
type Block = LightCyclesCell & {
  readonly width: number;
  readonly height: number;
};

const { width, height } = LIGHT_CYCLES_CONFIG;
export const GATES = {
  column: width / 2 - 4,
  row: height / 2 - 4,
  length: 8,
} as const;

function mirrored(x: number, y: number, w: number, h: number): Block[] {
  return [x, width - x - w].flatMap((left) =>
    [y, height - y - h].map((top) => ({ x: left, y: top, width: w, height: h }))
  );
}

function layout(
  name: 'islands' | 'switchbacks' | 'vault',
  blocks: readonly Block[]
) {
  const solid = new Set<number>();
  for (const block of blocks)
    for (let y = block.y; y < block.y + block.height; y++)
      for (let x = block.x; x < block.x + block.width; x++)
        solid.add(y * width + x);
  return { name, blocks, solid };
}

const islands = layout('islands', [
  ...mirrored(12, 8, 4, 3),
  ...mirrored(4, 4, 2, 2),
]);
const switchbacks = layout('switchbacks', [
  ...mirrored(11, 10, 6, 2),
  ...mirrored(18, 7, 1, 5),
]);
const vault = layout('vault', [
  ...mirrored(13, 8, 5, 2),
  ...mirrored(13, 10, 2, 2),
  ...mirrored(5, 12, 3, 1),
]);

export function courseLayout(arena: Arena) {
  if (!arena.circuit) return undefined;
  switch ((arena.round ?? 1) % 3) {
    case 1:
      return islands;
    case 2:
      return switchbacks;
    default:
      return vault;
  }
}

export function validCourse(arena: Arena & { trails: string }): boolean {
  if (!arena.circuit && !arena.gates) return true;
  if (arena.width !== width || arena.height !== height) return false;
  const layout = courseLayout(arena);
  if (layout)
    for (const index of layout.solid)
      if (arena.trails[index] !== '.') return false;
  return true;
}

export function gateExit(arena: Arena, cell: LightCyclesCell): LightCyclesCell {
  if (!arena.gates) return cell;
  const { x, y } = cell;
  if (y >= GATES.row && y < GATES.row + GATES.length) {
    if (x === -1) return { x: arena.width - 1, y };
    if (x === arena.width) return { x: 0, y };
  }
  if (x >= GATES.column && x < GATES.column + GATES.length) {
    if (y === -1) return { x, y: arena.height - 1 };
    if (y === arena.height) return { x, y: 0 };
  }
  return cell;
}

export function courseOf(state: Course): Course {
  return {
    ...(state.circuit ? { circuit: true } : {}),
    ...(state.gates ? { gates: true } : {}),
    ...(state.overtime ? { overtime: true } : {}),
  };
}

export function courseChoice(state: Course, choice: string): Course | null {
  const flags = courseOf(state);
  switch (choice) {
    case 'circuit':
      return { ...flags, circuit: true };
    case 'open':
      return courseOf({ ...flags, circuit: undefined });
    case 'gates':
      return { ...flags, gates: true };
    case 'walls':
      return courseOf({ ...flags, gates: undefined });
    case 'overtime':
      return { ...flags, overtime: true };
    case 'standard':
      return courseOf({ ...flags, overtime: undefined });
    default:
      return /^[1-9]$/.test(choice) ? flags : null;
  }
}
