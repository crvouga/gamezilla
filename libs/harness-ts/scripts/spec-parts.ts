// @io-wall-ok locale

import { present } from '@pkgs/assert-root-shared-ts/present';
import type { ReplayPlan } from '@pkgs/quint-server-ts/trace-runs';
import { sliceReplays } from '@pkgs/quint-server-ts/trace-runs';

export type Part = { readonly index: number; readonly count: number };
export type Slice = { readonly index: number; readonly count: number };

export type SpecUnit = {
  readonly path: string;
  readonly slice?: Slice | undefined;
  readonly weight: number;
  readonly variants?: number;
  readonly replays?: ModelReplays | undefined;
};

export type ModelReplays = {
  readonly pr: number;
  readonly nightly: number;
  readonly nightlyCost?: number;
};

export type PlannedModel = ReplayPlan & {
  readonly nightlyReplayCost?: number;
};

export const SLICE_SCENARIOS = 6;
export const MODEL_SLICES = 8;

export const MODEL_WEIGHT = 128;
export const VERIFY_WEIGHT = 1;
export const TRACE_WEIGHT = 2;
export const MODEL_FILE_REPLAYS = 4;
export const NIGHTLY_REPLAY_SCALE = 4;
const MAX_MODEL_FILES = 64;
export const PART_REPLAYS = 16;
export const PART_LOAD = 30;

function isFeature(path: string): boolean {
  return path.endsWith('.feature');
}

type LineKind = 'scenario' | 'outline' | 'examples' | 'row' | 'inert' | 'text';

type WeightCount = {
  weight: number;
  inExamples: boolean;
  headerSeen: boolean;
};

function lineKind(line: string): LineKind {
  if (/^(Scenario|Example):/.test(line)) return 'scenario';
  if (/^(Scenario Outline|Scenario Template):/.test(line)) return 'outline';
  if (/^(Examples|Scenarios):/.test(line)) return 'examples';
  if (line.startsWith('|')) return 'row';
  const inert = line === '' || line.startsWith('#') || line.startsWith('@');
  return inert ? 'inert' : 'text';
}

function countLine(count: WeightCount, kind: LineKind): void {
  if (kind === 'scenario') {
    count.weight += 1;
    count.inExamples = false;
  } else if (kind === 'outline' || kind === 'text') {
    count.inExamples = false;
  } else if (kind === 'examples') {
    count.inExamples = true;
    count.headerSeen = false;
  } else if (kind === 'row' && count.inExamples) {
    if (count.headerSeen) count.weight += 1;
    count.headerSeen = true;
  }
}

export function specWeight(path: string, source: string): number {
  if (path.endsWith('.qnt')) return MODEL_WEIGHT;
  if (!isFeature(path)) return VERIFY_WEIGHT;
  const count: WeightCount = {
    weight: 0,
    inExamples: false,
    headerSeen: false,
  };
  for (const raw of source.split('\n')) {
    countLine(count, lineKind(raw.trim()));
  }
  return Math.max(1, count.weight);
}

export function specUnits(
  path: string,
  source: string,
  partCount = 1,
  plan?: PlannedModel | null
): readonly SpecUnit[] {
  if (path.endsWith('.qnt') && plan !== undefined && plan !== null)
    return plannedModelUnits(path, plan);
  const weight = specWeight(path, source);
  if (!isFeature(path) && !path.endsWith('.qnt')) return [{ path, weight }];
  const count = path.endsWith('.qnt')
    ? Math.max(
        MODEL_SLICES,
        2 ** Math.floor(Math.log2(Math.max(1, partCount / 2)))
      )
    : Math.ceil(weight / SLICE_SCENARIOS);
  if (count <= 1) return [{ path, weight }];
  return Array.from({ length: count }, (_, index) => ({
    path,
    slice: { index, count },
    weight: path.endsWith('.qnt')
      ? 2 * (Math.floor(64 / count) + (index < 64 % count ? 1 : 0))
      : weight / count,
  }));
}

export function plannedModelUnits(
  path: string,
  plan: PlannedModel
): readonly SpecUnit[] {
  const count = plannedModelFiles(plan);
  const cost = plan.nightlyReplayCost;
  return Array.from({ length: count }, (_, index) => {
    const slice = { index, count };
    const replays: ModelReplays = {
      pr: sliceReplays(plan, 'pr', slice),
      nightly: sliceReplays(plan, 'nightly', slice),
      ...(cost === undefined ? {} : { nightlyCost: cost }),
    };
    return {
      path,
      ...(count === 1 ? {} : { slice }),
      weight:
        TRACE_WEIGHT *
        Math.max(replays.pr, nightlyLoad(replays) / NIGHTLY_REPLAY_SCALE),
      replays,
    };
  });
}

function nightlyLoad(replays: ModelReplays): number {
  return replays.nightly * (replays.nightlyCost ?? 1);
}

export function plannedModelFiles(plan: PlannedModel): number {
  const cost = plan.nightlyReplayCost ?? 1;
  const heaviest = (profile: 'pr' | 'nightly', count: number) =>
    Math.max(
      ...Array.from({ length: count }, (_, index) =>
        sliceReplays(plan, profile, { index, count })
      )
    );
  for (let count = 1; count < MAX_MODEL_FILES; count++) {
    if (
      heaviest('pr', count) <= MODEL_FILE_REPLAYS &&
      heaviest('nightly', count) * cost <= PART_REPLAYS * NIGHTLY_REPLAY_SCALE
    )
      return count;
  }
  return MAX_MODEL_FILES;
}

export function partLoad(units: readonly SpecUnit[]): {
  readonly load: number;
  readonly pr: number;
  readonly nightly: number;
} {
  let load = 0;
  let pr = 0;
  let nightly = 0;
  for (const unit of units) {
    if (unit.replays === undefined) {
      load += unit.weight;
      continue;
    }
    pr += unit.replays.pr;
    nightly += nightlyLoad(unit.replays);
  }
  return { load: load + TRACE_WEIGHT * pr, pr, nightly };
}

function unitKey(unit: SpecUnit): string {
  return `${unit.path}#${String(unit.slice?.index ?? 0)}`;
}

type PartLoad = { load: number; units: SpecUnit[] };

export function partOf(
  units: readonly SpecUnit[],
  part: Part
): readonly SpecUnit[] {
  return partsOf(units, part.count)[part.index] ?? [];
}

export function partsOf(
  units: readonly SpecUnit[],
  count: number
): readonly (readonly SpecUnit[])[] {
  if (units.some((unit) => unit.variants !== undefined))
    return boundedSpecParts(units, count);
  const loads: PartLoad[] = Array.from({ length: count }, (_, index) => ({
    load: index === 0 ? 1 : 0,
    units: [],
  }));
  const models: SpecUnit[] = [];
  const rest: SpecUnit[] = [];
  for (const unit of units) {
    if (unit.path.endsWith('.qnt')) models.push(unit);
    else rest.push(unit);
  }
  placeOnLightest(loads, models);
  for (const unit of rest) {
    const index = specOwner(unit.path, count, unit.slice?.index ?? 0);
    present(loads[index], 'loads[index]').units.push(unit);
  }
  fillEmptyParts(loads);
  return Object.freeze(
    loads.map((part) =>
      Object.freeze(
        part.units.sort((a, b) => unitKey(a).localeCompare(unitKey(b)))
      )
    )
  );
}

function fillEmptyParts(loads: readonly PartLoad[]): void {
  for (const empty of loads) {
    if (empty.units.length > 0) continue;
    const donor = emptyPartDonor(loads);
    if (donor === undefined) continue;
    const index = donor.units.findLastIndex(isModel);
    const [unit] = donor.units.splice(
      index === -1 ? donor.units.length - 1 : index,
      1
    );
    if (unit !== undefined) {
      donor.load -= unit.weight;
      empty.units.push(unit);
      empty.load += unit.weight;
    }
  }
}

function isModel(unit: SpecUnit): boolean {
  return unit.path.endsWith('.qnt');
}

function emptyPartDonor(loads: readonly PartLoad[]): PartLoad | undefined {
  const heaviestFirst = loads
    .filter((candidate) => candidate.units.length > 1)
    .sort((a, b) => b.load - a.load);
  return (
    heaviestFirst.find((candidate) => candidate.units.some(isModel)) ??
    heaviestFirst[0]
  );
}

export function specOwner(path: string, count: number, slice = 0): number {
  const key = path.replaceAll('\\', '/').replace(/^(?:.*\/)?specs\//, '');
  let hash = 2166136261;
  for (const character of key) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return ((hash % count) + slice) % count;
}

function placeOnLightest(
  loads: readonly PartLoad[],
  units: readonly SpecUnit[]
): void {
  const ordered = [...units].sort(
    (a, b) => b.weight - a.weight || unitKey(a).localeCompare(unitKey(b))
  );
  for (const unit of ordered) {
    const lightest = lightestPart(loads);
    lightest.units.push(unit);
    lightest.load += unit.weight;
  }
}

function lightestPart(loads: readonly PartLoad[]): PartLoad {
  return loads.reduce(
    (lightest, candidate) =>
      candidate.load < lightest.load ? candidate : lightest,
    present(loads[0], 'loads[0]')
  );
}

export type ModelDraw = {
  readonly path: string;
  readonly traces: number;
  readonly maxSteps: number;
};

function isModelDraw(value: unknown): value is ModelDraw {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'traces' in value &&
    typeof value.traces === 'number' &&
    'maxSteps' in value &&
    typeof value.maxSteps === 'number'
  );
}

export function parseModelDraws(text: string): ModelDraw[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error('quint draw batch is not a list');
  const draws: ModelDraw[] = [];
  for (const entry of parsed) {
    if (!isModelDraw(entry))
      throw new Error('quint draw batch entry is malformed');
    draws.push(entry);
  }
  return draws;
}

export function modelDrawBatches(
  draws: readonly ModelDraw[]
): readonly (readonly ModelDraw[])[] {
  const batches: { cost: number; draws: ModelDraw[] }[] = [
    { cost: 0, draws: [] },
    { cost: 0, draws: [] },
  ];
  const cost = (draw: ModelDraw) => draw.traces * draw.maxSteps;
  for (const draw of [...draws].sort((a, b) => cost(b) - cost(a))) {
    const batch =
      present(batches[0], 'batches[0]').cost <=
      present(batches[1], 'batches[1]').cost
        ? present(batches[0], 'batches[0]')
        : present(batches[1], 'batches[1]');
    batch.draws.push(draw);
    batch.cost += cost(draw);
  }
  return batches
    .map((batch) => batch.draws)
    .filter((batch) => batch.length > 0);
}

function boundedSpecParts(
  units: readonly SpecUnit[],
  count: number
): readonly (readonly SpecUnit[])[] {
  const parts: SpecUnit[][] = Array.from({ length: count }, () => []);
  const loads = parts.map(() => ({ load: 0, pr: 0, nightly: 0 }));
  const ordered = [...units].sort(
    (a, b) =>
      b.weight - a.weight ||
      comparePaths(a.path, b.path) ||
      (a.slice?.index ?? 0) - (b.slice?.index ?? 0)
  );
  for (const unit of ordered) {
    const cost = partLoad([unit]);
    const owner = specOwner(unit.path, count, unit.slice?.index ?? 0);
    const index = boundedOwner(loads, owner, cost);
    present(parts[index], 'parts[index]').push(unit);
    const load = present(loads[index], 'loads[index]');
    load.load += cost.load;
    load.pr += cost.pr;
    load.nightly += cost.nightly;
  }
  rebalanceFeatures(parts);
  return Object.freeze(
    parts.map((part) =>
      Object.freeze(part.sort((a, b) => comparePaths(unitKey(a), unitKey(b))))
    )
  );
}

function rebalanceFeatures(parts: SpecUnit[][]): void {
  for (const full of parts) {
    const excess = partLoad(full).load - PART_LOAD;
    if (excess <= 0) continue;
    for (const other of parts) {
      const spare = PART_LOAD - partLoad(other).load;
      if (spare < excess) continue;
      if (swapFeatures(full, other, excess, spare)) break;
    }
  }
}

function swapFeatures(
  full: SpecUnit[],
  other: SpecUnit[],
  excess: number,
  spare: number
): boolean {
  for (const [i, large] of full.entries()) {
    if (large.variants === undefined || large.replays !== undefined) continue;
    for (const [j, small] of other.entries()) {
      if (small.variants === undefined || small.replays !== undefined) continue;
      const delta = large.weight - small.weight;
      if (delta < excess || delta > spare) continue;
      full[i] = small;
      other[j] = large;
      return true;
    }
  }
  return false;
}

function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function boundedOwner(
  loads: readonly ReturnType<typeof partLoad>[],
  owner: number,
  cost: ReturnType<typeof partLoad>
): number {
  let lightest = owner;
  for (let offset = 0; offset < loads.length; offset++) {
    const index = (owner + offset) % loads.length;
    const load = present(loads[index], 'loads[index]');
    if (
      load.load + cost.load <= PART_LOAD &&
      load.pr + cost.pr <= PART_REPLAYS &&
      load.nightly + cost.nightly <= PART_REPLAYS * NIGHTLY_REPLAY_SCALE
    )
      return index;
    if (load.load < present(loads[lightest], 'loads[lightest]').load)
      lightest = index;
  }
  return lightest;
}
