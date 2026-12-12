import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { ReplayPlan } from '@pkgs/quint-server-ts/trace-runs';
import { sliceReplays } from '@pkgs/quint-server-ts/trace-runs';
import type { PlannedModel, SpecUnit } from './spec-parts';
import {
  MODEL_FILE_REPLAYS,
  MODEL_SLICES,
  MODEL_WEIGHT,
  modelDrawBatches,
  NIGHTLY_REPLAY_SCALE,
  PART_REPLAYS,
  partLoad,
  partOf,
  partsOf,
  plannedModelFiles,
  plannedModelUnits,
  SLICE_SCENARIOS,
  specOwner,
  specUnits,
  specWeight,
  TRACE_WEIGHT,
  VERIFY_WEIGHT,
} from './spec-parts';

describe('specWeight', () => {
  test('counts scenarios and outline example rows', () => {
    const feature = [
      'Feature: f',
      '  Scenario: one',
      '    Given x',
      '  Scenario Outline: many',
      '    Given <n>',
      '    Examples:',
      '      | n |',
      '      | 1 |',
      '      | 2 |',
      '  Example: two',
      '    Given y',
    ].join('\n');
    expect(specWeight('a.feature', feature)).toBe(4);
  });

  test('a model weighs a fixed amount; an empty feature weighs 1', () => {
    expect(specWeight('m.qnt', '')).toBe(MODEL_WEIGHT);
    expect(specWeight('a.feature', 'Feature: f')).toBe(1);
  });
});

describe('specUnits', () => {
  const scenarios = (n: number): string =>
    [
      'Feature: f',
      ...Array.from({ length: n }, (_, i) => `  Scenario: s${String(i)}`),
    ].join('\n');

  test('a short feature is one file', () => {
    expect(specUnits('a.feature', scenarios(SLICE_SCENARIOS))).toEqual([
      { path: 'a.feature', weight: SLICE_SCENARIOS },
    ]);
  });

  test('a long feature is sliced; the slices cover its weight', () => {
    const units = specUnits('a.feature', scenarios(SLICE_SCENARIOS * 2 + 1));
    expect(units.map((u) => u.slice)).toEqual([
      { index: 0, count: 3 },
      { index: 1, count: 3 },
      { index: 2, count: 3 },
    ]);
    expect(units.reduce((sum, u) => sum + u.weight, 0)).toBe(
      SLICE_SCENARIOS * 2 + 1
    );
  });

  test('a model spreads its traces over MODEL_SLICES files', () => {
    expect(specUnits('m.qnt', '')).toHaveLength(MODEL_SLICES);
  });

  test('a decision table, structure or objective is one unit', () => {
    for (const path of ['a.dmn', 's.als', 'o.openslo.yaml']) {
      expect(specUnits(path, 'Scenario: x\n'.repeat(20))).toEqual([
        { path, weight: VERIFY_WEIGHT },
      ]);
    }
  });
});

const plan: ReplayPlan = {
  seed: '0x2a',
  traces: 10,
  cover: [1, 4],
  replayed: [1, 4],
  regressions: 2,
  determinism: true,
  variants: 3,
};

const sum = (units: readonly SpecUnit[], profile: 'pr' | 'nightly') =>
  units.reduce(
    (total, unit) => total + present(unit.replays, 'unit.replays')[profile],
    0
  );

describe('a planned model', () => {
  test('counts the replays the gate runs for every variant, not the draw', () => {
    expect(sliceReplays(plan, 'pr', { index: 0, count: 1 })).toBe(3 * 6);
    expect(sliceReplays(plan, 'nightly', { index: 0, count: 1 })).toBe(
      3 * 6 + 8
    );
  });

  test('spreads them over the fewest files of at most MODEL_FILE_REPLAYS', () => {
    const units = plannedModelUnits('specs/g/m.qnt', plan);
    expect(sum(units, 'pr')).toBe(18);
    expect(sum(units, 'nightly')).toBe(26);
    expect(
      units.every(
        (unit) => present(unit.replays, 'unit.replays').pr <= MODEL_FILE_REPLAYS
      )
    ).toBe(true);
    const fewer = units.length - 1;
    expect(
      Array.from({ length: fewer }, (_, index) =>
        sliceReplays(plan, 'pr', { index, count: fewer })
      ).some((replays) => replays > MODEL_FILE_REPLAYS)
    ).toBe(true);
    for (const unit of units)
      expect(unit.weight).toBe(
        TRACE_WEIGHT *
          Math.max(
            present(unit.replays, 'unit.replays').pr,
            present(unit.replays, 'unit.replays').nightly / NIGHTLY_REPLAY_SCALE
          )
      );
  });
});

describe('a planned model that overfills one file', () => {
  // regression: nightly-model-replays-overfill-one-file
  test('a model drawing far more traces than it covers splits its nightly replays to fit a part', () => {
    const wide: ReplayPlan = {
      seed: '0x67932',
      traces: 128,
      cover: [2, 6],
      replayed: [2, 6],
      regressions: 0,
      determinism: false,
      variants: 1,
    };
    const units = plannedModelUnits('specs/games/secret-choices.qnt', wide);
    expect(sum(units, 'pr')).toBe(2);
    expect(sum(units, 'nightly')).toBe(128);
    expect(units.length).toBe(2);
    for (const unit of units) {
      expect(present(unit.replays, 'unit.replays').pr).toBeLessThanOrEqual(
        MODEL_FILE_REPLAYS
      );
      expect(present(unit.replays, 'unit.replays').nightly).toBeLessThanOrEqual(
        PART_REPLAYS * NIGHTLY_REPLAY_SCALE
      );
    }
  });
});

describe('a planned model measured heavier', () => {
  // regression: secret-choices-nightly-parts-overrun
  test('a model measured heavier spreads its nightly replays over more files and parts', () => {
    const wide: PlannedModel = {
      seed: '0x67932',
      traces: 128,
      cover: [2, 6],
      replayed: [2, 6],
      regressions: 5,
      determinism: false,
      variants: 1,
    };
    const heavy: PlannedModel = { ...wide, nightlyReplayCost: 4 };
    const light = plannedModelUnits('specs/games/secret-choices.qnt', wide);
    const units = plannedModelUnits('specs/games/secret-choices.qnt', heavy);
    expect(light.length).toBe(3);
    expect(units.length).toBe(9);
    expect(sum(units, 'pr')).toBe(sum(light, 'pr'));
    expect(sum(units, 'nightly')).toBe(133);
    for (const unit of units) {
      expect(present(unit.replays, 'unit.replays').pr).toBeLessThanOrEqual(
        MODEL_FILE_REPLAYS
      );
      expect(partLoad([unit]).nightly).toBe(
        4 * present(unit.replays, 'unit.replays').nightly
      );
      expect(partLoad([unit]).nightly).toBeLessThanOrEqual(
        PART_REPLAYS * NIGHTLY_REPLAY_SCALE
      );
      expect(partLoad([unit]).load).toBe(
        TRACE_WEIGHT * present(unit.replays, 'unit.replays').pr
      );
    }
    expect(plannedModelFiles(heavy)).toBe(units.length);
  });
});

describe('a planned model in a part', () => {
  test('a package that plans replays sizes its models by them', () => {
    expect(specUnits('specs/g/m.qnt', '', 64, plan)).toEqual(
      plannedModelUnits('specs/g/m.qnt', plan)
    );
    expect(specUnits('specs/g/m.qnt', '', 1, null)).toEqual(
      specUnits('specs/g/m.qnt', '', 1)
    );
  });

  test('a part counts a gate replay as TRACE_WEIGHT scenario units', () => {
    const units = plannedModelUnits('specs/g/m.qnt', plan);
    expect(partLoad([...units, { path: 'a.feature', weight: 5 }])).toEqual({
      load: 5 + TRACE_WEIGHT * 18,
      pr: 18,
      nightly: 26,
    });
  });
});

const unit = (path: string, weight: number): SpecUnit => ({ path, weight });
const units = [unit('a', 10), unit('b', 6), unit('c', 5), unit('d', 1)];
const paths = (list: readonly SpecUnit[]) => list.map((u) => u.path);

function tracesOfPart(part: readonly SpecUnit[], traceCount: number): number[] {
  return part.flatMap((unit) => {
    const slice = present(unit.slice, 'unit.slice');
    return Array.from({ length: traceCount }, (_, i) => i).filter(
      (i) => i % slice.count === slice.index
    );
  });
}

function sliceIndexesOf(parts: readonly (readonly SpecUnit[])[]): unknown[][] {
  return parts.map((part) => part.map((unit) => unit.slice?.index));
}

describe('partOf', () => {
  // regression: github-chess-spec-trace-batch-timeout
  test('sixty-four parts preserve all 256 matched-game traces in smaller batches', () => {
    const units = specUnits('specs/games/matched-game.qnt', '', 64);
    const parts = Array.from({ length: 64 }, (_, index) =>
      partOf(units, { index, count: 64 })
    );
    const traces = parts.map((part) => tracesOfPart(part, 256));
    expect(traces.flat().sort((a, b) => a - b)).toEqual(
      Array.from({ length: 256 }, (_, i) => i)
    );
    expect(Math.max(...traces.map((part) => part.length))).toBe(8);
  });

  // regression: github-matchmaking-spec-single-part-timeout
  test('eight matchmaking parts replay all 128 traces exactly once', () => {
    const units = specUnits('specs/matchmaking/matching.qnt', '', 8);
    expect(units).toEqual(specUnits('specs/matchmaking/matching.qnt', '', 1));
    const parts = Array.from({ length: 8 }, (_, index) =>
      partOf(units, { index, count: 8 })
    );
    const traces = parts.map((part) => tracesOfPart(part, 128));
    expect(traces.flat().sort((a, b) => a - b)).toEqual(
      Array.from({ length: 128 }, (_, i) => i)
    );
    expect(traces.every((part) => part.length === 16)).toBe(true);
  });
});

describe('partOf board parts', () => {
  // regression: github-chess-board-spec-single-part-timeout
  test('eight board parts retain every unit of the original seven-model suite', () => {
    const original = Array.from(
      { length: 7 },
      (_, i) => `specs/chess-board/model-${i}.qnt`
    ).flatMap((path) => specUnits(path, '', 1));
    const split = [...new Set(original.map((u) => u.path))].flatMap((path) =>
      specUnits(path, '', 8)
    );
    expect(split).toEqual(original);
    const parts = Array.from({ length: 8 }, (_, index) =>
      partOf(split, { index, count: 8 })
    );
    expect(
      parts
        .flat()
        .sort(
          (a, b) =>
            a.path.localeCompare(b.path) ||
            present(a.slice, 'a.slice').index -
              present(b.slice, 'b.slice').index
        )
    ).toEqual(original);
    expect(Math.max(...parts.map((part) => part.length))).toBe(7);
  });
});

describe('partOf ownership', () => {
  test('every unit lands in exactly one part', () => {
    const parts = [0, 1, 2].map((index) => partOf(units, { index, count: 3 }));
    expect(paths(parts.flat()).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  test('stable ownership keeps unrelated units in place when weights change', () => {
    expect(paths(partOf(units, { index: 0, count: 2 }))).toEqual(['a', 'c']);
    expect(paths(partOf(units, { index: 1, count: 2 }))).toEqual(['b', 'd']);
    const changed = units.map((unit) => ({
      ...unit,
      weight: unit.weight * 10,
    }));
    for (const index of [0, 1])
      expect(paths(partOf(changed, { index, count: 2 }))).toEqual(
        paths(partOf(units, { index, count: 2 }))
      );
  });

  test('slices of one spec are distinct units', () => {
    const sliced: SpecUnit[] = [0, 1].map((index) => ({
      path: 'a',
      slice: { index, count: 2 },
      weight: 5,
    }));
    const parts = [0, 1].map((index) => partOf(sliced, { index, count: 2 }));
    expect(sliceIndexesOf(parts)).toEqual([[0], [1]]);
  });
});

describe('partOf bounded batches', () => {
  test('the three friends models retain all traces in bounded batches', () => {
    // regression: spec-model-part-budget
    // regression: spec-task-batches-over-budget
    const models = [
      'specs/friends/friendship.qnt',
      'specs/spaces/space-hosting.qnt',
      'specs/spaces/space-recovery.qnt',
    ];
    const units = models.flatMap((path) => specUnits(path, '', 64));
    const parts = Array.from({ length: 64 }, (_, index) =>
      partOf(units, { index, count: 64 })
    );
    const tracesOf = (unit: SpecUnit) =>
      Array.from({ length: 64 }, (_, index) => index).filter(
        (index) => index % (unit.slice?.count ?? 1) === (unit.slice?.index ?? 0)
      );
    for (const path of models) {
      const traces = parts
        .flat()
        .filter((unit) => unit.path === path)
        .flatMap(tracesOf);
      expect(traces.sort((a, b) => a - b)).toEqual(
        Array.from({ length: 64 }, (_, index) => index)
      );
    }
    for (const part of parts) {
      expect(part.flatMap(tracesOf).length).toBeLessThanOrEqual(4);
      for (const unit of part)
        expect(tracesOf(unit).length).toBeLessThanOrEqual(2);
    }
  });
});

test('preparation retains every draw and bounds the workers for the combined chess suite', () => {
  const draws = [
    [96, 14],
    [256, 24],
    [16, 8],
    [96, 18],
    [16, 24],
    [64, 16],
    [32, 16],
    [32, 16],
    [32, 12],
    [80, 120],
    [48, 48],
    [32, 24],
    [64, 64],
    [24, 32],
    [16, 8],
    [24, 12],
    [48, 18],
    [64, 32],
    [24, 12],
    [6, 8],
    [16, 8],
  ].map(([traces, maxSteps], index) => ({
    path: `model-${index}.qnt`,
    traces: present(traces, 'traces'),
    maxSteps: present(maxSteps, 'maxSteps'),
  }));
  const batches = modelDrawBatches(draws);
  expect(batches).toHaveLength(2);
  expect(batches.flat().sort((a, b) => a.path.localeCompare(b.path))).toEqual(
    [...draws].sort((a, b) => a.path.localeCompare(b.path))
  );
  const cost = (batch: typeof draws) =>
    batch.reduce((sum, draw) => sum + draw.traces * draw.maxSteps, 0);
  expect(
    Math.max(...batches.map((batch) => cost([...batch])))
  ).toBeLessThanOrEqual(cost(draws) / 2 + 128);
});

test('a whole-feature swap fits a final five cases into fragmented capacity', () => {
  const units = [10, 10, 7, 9, 9, 8, 5].map((weight, index) => {
    const owner = index < 3 ? 0 : 1;
    const path = present(
      ['a', 'b']
        .map((name) => `${index}-${name}.feature`)
        .find((name) => specOwner(name, 2) === owner),
      'feature owner'
    );
    return { path, variants: weight, weight };
  });
  const parts = partsOf(units, 2);
  expect(parts.map((part) => partLoad(part).load)).toEqual([29, 29]);
  expect(
    parts
      .flat()
      .map((unit) => unit.path)
      .sort()
  ).toEqual(units.map((unit) => unit.path).sort());
  expect(partsOf([...units].reverse(), 2)).toEqual(parts);
});
