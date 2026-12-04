import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import {
  MATCHMAKING_MAX_GROUP_SIZE,
  MATCHMAKING_MIN_GROUP_SIZE,
} from './payload-limits';

type Candidate = { readonly id: string };
export type GroupPlan<T extends Candidate> = {
  readonly candidates: readonly T[];
  readonly groupSize: number;
  readonly maxGroups: number;
  readonly acceptsPair: (a: T, b: T) => boolean;
};

type GroupSearch<T extends Candidate> = Pick<
  GroupPlan<T>,
  'groupSize' | 'acceptsPair'
>;

type SearchFrame<T> = {
  readonly group: readonly T[];
  readonly remaining: readonly T[];
  cursor: number;
};

function openFrame<T>(
  group: readonly T[],
  remaining: readonly T[]
): SearchFrame<T> {
  return { group, remaining, cursor: 0 };
}

function nextChild<T extends Candidate>(
  frame: SearchFrame<T>,
  search: GroupSearch<T>
): SearchFrame<T> | undefined {
  const needed = search.groupSize - frame.group.length;
  for (let i = frame.cursor; i <= frame.remaining.length - needed; i += 1) {
    const next = frame.remaining[i];
    if (next === undefined) continue;
    const after = frame.remaining
      .slice(i + 1)
      .filter((candidate) => search.acceptsPair(next, candidate));
    if (after.length < needed - 1) continue;
    frame.cursor = i + 1;
    return openFrame([...frame.group, next], after);
  }
  return undefined;
}

function searchFrameBound(candidateCount: number, groupSize: number): number {
  let frames = 0;
  let level = 1;
  for (let depth = 0; depth < groupSize; depth += 1) {
    frames += level;
    level *= candidateCount;
  }
  return frames;
}

function completeGroup<T extends Candidate>(
  first: T,
  remaining: readonly T[],
  search: GroupSearch<T>
): readonly T[] | null {
  const stack: SearchFrame<T>[] = [openFrame([first], remaining)];
  const maxSteps = 2 * searchFrameBound(remaining.length, search.groupSize) + 1;
  for (let step = 0; step < maxSteps; step += 1) {
    const top = stack.at(-1);
    if (top === undefined) return null;
    if (top.group.length === search.groupSize) return top.group;
    const child = nextChild(top, search);
    if (child === undefined) stack.pop();
    else stack.push(child);
  }
  throw new Error('matchmaking: group search exceeded its frame bound');
}

export function planGroups<T extends Candidate>(
  args: GroupPlan<T>
): readonly (readonly T[])[] {
  assert.ok(
    Number.isInteger(args.groupSize) &&
      args.groupSize >= MATCHMAKING_MIN_GROUP_SIZE &&
      args.groupSize <= MATCHMAKING_MAX_GROUP_SIZE,
    'matchmaking: invalid group size'
  );
  assert.ok(
    Number.isInteger(args.maxGroups) && args.maxGroups >= 0,
    'matchmaking: invalid group limit'
  );
  const groups: (readonly T[])[] = [];
  const taken = new Set<string>();
  for (let i = 0; i <= args.candidates.length - args.groupSize; i += 1) {
    if (groups.length >= args.maxGroups) break;
    const first = args.candidates[i];
    if (first === undefined || taken.has(first.id)) continue;
    const remaining = args.candidates
      .slice(i + 1)
      .filter(
        (candidate) =>
          !taken.has(candidate.id) && args.acceptsPair(first, candidate)
      );
    const group = completeGroup(first, remaining, args);
    if (group === null) continue;
    for (const member of group) taken.add(member.id);
    groups.push(group);
  }
  return groups;
}
