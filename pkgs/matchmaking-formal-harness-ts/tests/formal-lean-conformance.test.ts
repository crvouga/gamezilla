import { describe, expect, test } from 'bun:test';
import {
  field,
  items,
  naturals,
} from '@pkgs/matchmaking-formal-harness-ts/formal-json';
import {
  buildLean,
  leanVectors,
} from '@pkgs/matchmaking-formal-harness-ts/lean';
import { planGroups } from '@pkgs/matchmaking-root-shared-ts/groups';

type Candidate = { readonly id: string; readonly at: number };

function number(value: unknown, what: string): number {
  const [n] = naturals([value], what);
  if (n === undefined) throw new Error(`${what} missing`);
  return n;
}

function typescriptPlan(n: number, mask: number, size: number, max: number) {
  const candidates: Candidate[] = Array.from({ length: n }, (_, at) => ({
    id: `c${String(at)}`,
    at,
  }));
  const bit = (a: number, b: number) => Math.min(a, b) * n + Math.max(a, b);
  return planGroups({
    candidates,
    groupSize: size,
    maxGroups: max,
    acceptsPair: (a, b) =>
      a.at !== b.at && Math.floor(mask / 2 ** bit(a.at, b.at)) % 2 === 1,
  }).map((group) => group.map((member) => member.at));
}

describe('the TypeScript group planner agrees with the proved Lean model', () => {
  const build = buildLean();
  const vectors: unknown = build.ok ? leanVectors() : null;

  test('planGroups matches on every acceptance graph over up to five candidates', () => {
    expect(build.ok, build.output).toBe(true);
    const plans = items(field(vectors, 'plans'), 'plans');
    expect(plans.length).toBeGreaterThan(10_000);
    for (const row of plans) {
      const n = number(field(row, 'n'), 'n');
      const mask = number(field(row, 'mask'), 'mask');
      const size = number(field(row, 'size'), 'size');
      const max = number(field(row, 'max'), 'max');
      const lean = items(field(row, 'groups'), 'groups').map((group) => [
        ...naturals(group, 'group'),
      ]);
      expect(typescriptPlan(n, mask, size, max), JSON.stringify(row)).toEqual(
        lean
      );
    }
  }, 300_000);
});
