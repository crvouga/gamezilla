import {
  type LightCyclesSeat,
  lightCyclesSeatIndex,
} from './light-cycles-config';
import { type Course, courseLayout, gateExit } from './light-cycles-course';
import {
  EMPTY_CELL,
  type LightCyclesCrashCause,
  trailMark,
} from './light-cycles-state';

export type LightCyclesProposal = {
  readonly seat: LightCyclesSeat;
  readonly x: number;
  readonly y: number;
};

export type LightCyclesMoveCrash = Exclude<LightCyclesCrashCause, 'retired'>;

export type LightCyclesMoveOutcome = LightCyclesProposal & {
  readonly crash: LightCyclesMoveCrash | null;
};

export type LightCyclesMovement = {
  readonly trails: string;
  readonly outcomes: readonly LightCyclesMoveOutcome[];
};

export type LightCyclesArena = Course & {
  readonly round?: number;
  readonly trails: string;
  readonly width: number;
  readonly height: number;
};

function bySeat(a: LightCyclesProposal, b: LightCyclesProposal): number {
  return lightCyclesSeatIndex(a.seat) - lightCyclesSeatIndex(b.seat);
}

function crashOf(
  arena: LightCyclesArena,
  proposal: LightCyclesProposal,
  claims: ReadonlyMap<number, number>
): LightCyclesMoveCrash | null {
  const { x, y } = proposal;
  if (x < 0 || y < 0 || x >= arena.width || y >= arena.height) return 'wall';
  const index = y * arena.width + x;
  if (courseLayout(arena)?.solid.has(index)) return 'wall';
  if (arena.trails[index] !== EMPTY_CELL) return 'trail';
  return (claims.get(index) ?? 0) >= 2 ? 'contested' : null;
}

function claimCounts(
  arena: LightCyclesArena,
  proposals: readonly LightCyclesProposal[]
): ReadonlyMap<number, number> {
  const claims = new Map<number, number>();
  for (const { x, y } of proposals)
    if (x >= 0 && y >= 0 && x < arena.width && y < arena.height) {
      const index = y * arena.width + x;
      claims.set(index, (claims.get(index) ?? 0) + 1);
    }
  return claims;
}

function paintTrails(
  arena: LightCyclesArena,
  outcomes: readonly LightCyclesMoveOutcome[]
): string {
  const cells = arena.trails.split('');
  for (const outcome of outcomes)
    if (outcome.crash === null)
      cells[outcome.y * arena.width + outcome.x] = trailMark(outcome.seat);
  return cells.join('');
}

export function resolveMovement(
  arena: LightCyclesArena,
  proposals: readonly LightCyclesProposal[]
): LightCyclesMovement {
  if (arena.trails.length !== arena.width * arena.height)
    throw new Error('Light Cycles trails do not match the arena');
  const sorted = proposals
    .map((proposal) =>
      arena.gates ? { ...proposal, ...gateExit(arena, proposal) } : proposal
    )
    .sort(bySeat);
  if (new Set(sorted.map((proposal) => proposal.seat)).size !== sorted.length)
    throw new Error('one Light Cycles rider proposed twice');
  const claims = claimCounts(arena, sorted);
  const outcomes = sorted.map(
    (proposal): LightCyclesMoveOutcome => ({
      ...proposal,
      crash: crashOf(arena, proposal, claims),
    })
  );
  return { trails: paintTrails(arena, outcomes), outcomes };
}
