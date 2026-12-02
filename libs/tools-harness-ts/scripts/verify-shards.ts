import { present } from '@pkgs/assert-root-shared-ts/present';
import type { PlannedTask } from './turbo-preflight';
import { transferable, verifyStages } from './verify-stages';

export type VerifyTask = PlannedTask & {
  readonly command: string;
  readonly directory: string;
  readonly seconds: number;
  readonly durationSource: 'history' | 'family' | 'fallback';
};
export type VerifyShard = {
  readonly index: number;
  readonly stage: 'prerequisites' | 'verifications' | 'consumers';
  readonly seconds: number;
  readonly tasks: readonly VerifyTask[];
};
export type VerifyPlan = {
  readonly version: 2;
  readonly tasks: readonly VerifyTask[];
  readonly shards: readonly VerifyShard[];
};

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Follows parent links to the root of `id` and points every node on the way straight at it. */
function rootIn(parent: Map<string, string>, id: string): string {
  const path: string[] = [];
  let current = id;
  for (let hops = 0; hops <= parent.size; hops++) {
    const next = present(parent.get(current), 'parent.get(id)');
    if (next === current) break;
    path.push(current);
    current = next;
  }
  for (const node of path) parent.set(node, current);
  return current;
}

function groups(tasks: readonly VerifyTask[]): VerifyTask[][] {
  const parent = new Map(tasks.map((task) => [task.taskId, task.taskId]));
  const root = (id: string): string => rootIn(parent, id);
  for (const task of tasks)
    for (const dep of task.dependencies)
      if (parent.has(dep)) parent.set(root(dep), root(task.taskId));
  const result = new Map<string, VerifyTask[]>();
  for (const task of tasks) {
    const key = root(task.taskId);
    const group = result.get(key) ?? [];
    group.push(task);
    result.set(key, group);
  }
  return [...result.values()];
}

function solverTask(taskId: string): boolean {
  return (
    /#verify:models(?::\d+){0,2}$/.test(taskId) ||
    taskId === '@apps/product-ts#test:contract' ||
    /@apps\/product-ts#test:contract:\d+$/.test(taskId)
  );
}

function modelCount(tasks: readonly VerifyTask[]): number {
  return tasks.filter((task) => !task.hit && solverTask(task.taskId)).length;
}

function lighter(a: VerifyShard, b: VerifyShard): boolean {
  return (
    a.seconds < b.seconds ||
    (a.seconds === b.seconds &&
      (a.tasks.filter(unknown).length < b.tasks.filter(unknown).length ||
        (a.tasks.filter(unknown).length === b.tasks.filter(unknown).length &&
          a.tasks.length < b.tasks.length)))
  );
}

function cost(group: readonly VerifyTask[]): number {
  return group.reduce((sum, task) => sum + taskWeight(task), 0);
}

export function shardWidth(
  ordered: readonly (readonly VerifyTask[])[],
  count: number,
  targetSeconds: number | undefined
): number {
  if (targetSeconds === undefined) return count;
  if (!Number.isFinite(targetSeconds) || targetSeconds <= 0)
    throw new Error('Shard target must be a positive number of seconds');
  return Math.min(count, preferredWidth(ordered, targetSeconds));
}

function preferredWidth(
  ordered: readonly (readonly VerifyTask[])[],
  targetSeconds: number
): number {
  const solvers = ordered.filter((group) => modelCount(group) > 0).length;
  const rest = ordered.filter((group) => modelCount(group) === 0);
  const own = rest.filter((group) => cost(group) >= targetSeconds).length;
  const packed = rest
    .filter((group) => cost(group) < targetSeconds)
    .reduce((sum, group) => sum + cost(group), 0);
  return Math.max(1, solvers + own + Math.ceil(packed / targetSeconds));
}

function deadlineWidth(
  ordered: readonly (readonly VerifyTask[])[],
  fillSeconds: number
): number {
  const own = ordered.filter((group) => cost(group) >= fillSeconds).length;
  const packed = ordered
    .filter((group) => cost(group) < fillSeconds)
    .reduce((sum, group) => sum + cost(group), 0);
  return Math.max(1, own + Math.ceil(packed / fillSeconds));
}

export type ShardCapacity = {
  readonly runners: number;
  readonly fillSeconds: number;
};

export type ShardSizing = {
  readonly setupSeconds: number;
  readonly setupMultiple: number;
  readonly slots: number;
};

export type ShardTarget = {
  readonly targetSeconds: number;
  readonly uncachedSeconds: number;
  readonly longestGroupSeconds: number;
  readonly efficiencySeconds: number;
};

export function adaptiveShardTarget(
  tasks: readonly VerifyTask[],
  sizing: ShardSizing,
  fillSeconds = Number.POSITIVE_INFINITY
): ShardTarget {
  if (
    !(sizing.setupSeconds > 0) ||
    !(sizing.setupMultiple > 0) ||
    !Number.isSafeInteger(sizing.slots) ||
    sizing.slots < 1
  )
    throw new Error('Shard sizing needs positive setup, multiple and slots');
  const verifications = verifyStages(
    [...tasks].sort((a, b) => compare(a.taskId, b.taskId))
  ).verifications;
  const longestGroupSeconds = Math.max(
    0,
    ...groups(verifications).map((group) => cost(group))
  );
  const efficiencySeconds =
    sizing.setupMultiple * sizing.setupSeconds * sizing.slots;
  return {
    targetSeconds: Math.min(
      fillSeconds,
      Math.max(efficiencySeconds, longestGroupSeconds)
    ),
    uncachedSeconds: cost(verifications),
    longestGroupSeconds,
    efficiencySeconds,
  };
}

type Bin = {
  index: number;
  stage: 'verifications';
  seconds: number;
  tasks: VerifyTask[];
};

function assertShardInputs(count: number, capacity?: ShardCapacity): void {
  if (!Number.isSafeInteger(count) || count < 1 || count > 64)
    throw new Error('VERIFY_SHARDS must be an integer in 1..64');
  if (
    capacity !== undefined &&
    (!Number.isSafeInteger(capacity.runners) ||
      capacity.runners < 1 ||
      !(capacity.fillSeconds > 0))
  )
    throw new Error('Shard capacity needs positive runners and fill seconds');
}

function emptyBins(count: number): Bin[] {
  return Array.from(
    { length: count },
    (_, index): Bin => ({
      index,
      stage: 'verifications',
      seconds: 0,
      tasks: [],
    })
  );
}

function orderedGroups(verifications: readonly VerifyTask[]): VerifyTask[][] {
  return groups(
    [...verifications].sort((a, b) => compare(a.taskId, b.taskId))
  ).sort(
    (a, b) =>
      cost(b) - cost(a) ||
      compare(present(a[0], 'a[0]').taskId, present(b[0], 'b[0]').taskId)
  );
}

function capacityCap(
  count: number,
  ordered: readonly (readonly VerifyTask[])[],
  capacity: ShardCapacity | undefined
): number {
  if (capacity === undefined) return count;
  return Math.min(
    count,
    Math.max(capacity.runners, deadlineWidth(ordered, capacity.fillSeconds))
  );
}

function placementOf(
  ordered: VerifyTask[][],
  targetSeconds: number | undefined
): VerifyTask[][] {
  if (targetSeconds === undefined) return ordered;
  return [
    ...ordered.filter((group) => modelCount(group) > 0),
    ...ordered.filter((group) => modelCount(group) === 0),
  ];
}

function chooseBin(
  group: readonly VerifyTask[],
  bins: Bin[],
  isolate: boolean
): Bin {
  const leastModels = Math.min(...bins.map((bin) => modelCount(bin.tasks)));
  const free = bins.filter((bin) => modelCount(bin.tasks) === 0);
  const candidates = modelCount(group)
    ? bins.filter((bin) => modelCount(bin.tasks) === leastModels)
    : isolate && free.length > 0
      ? free
      : bins;
  return candidates.reduce((best, candidate) =>
    lighter(candidate, best) ? candidate : best
  );
}

function placeGroups(
  placement: readonly (readonly VerifyTask[])[],
  bins: Bin[],
  isolate: boolean
): void {
  for (const group of placement) {
    const bin = chooseBin(group, bins, isolate);
    bin.tasks.push(...group);
    bin.seconds += cost(group);
  }
}

function shardList(
  every: readonly Bin[],
  stages: {
    readonly prerequisites: readonly VerifyTask[];
    readonly consumers: readonly VerifyTask[];
  }
): VerifyShard[] {
  const shards: VerifyShard[] = [...every];
  for (const stage of ['prerequisites', 'consumers'] as const)
    shards.push({
      index: shards.length,
      stage,
      tasks: stages[stage],
      seconds: cost(stages[stage]),
    });
  return shards;
}

export function balanceShards(
  tasks: readonly VerifyTask[],
  count: number,
  targetSeconds?: number,
  capacity?: ShardCapacity
): VerifyPlan {
  assertShardInputs(count, capacity);
  const every = emptyBins(count);
  const canonical = [...tasks].sort((a, b) => compare(a.taskId, b.taskId));
  const stages = verifyStages(canonical);
  const ordered = orderedGroups(stages.verifications);
  const cap = capacityCap(count, ordered, capacity);
  const bins = every.slice(0, shardWidth(ordered, cap, targetSeconds));
  const isolate =
    targetSeconds !== undefined &&
    preferredWidth(ordered, targetSeconds) <= cap;
  placeGroups(placementOf(ordered, targetSeconds), bins, isolate);
  const plan: VerifyPlan = {
    version: 2,
    tasks: canonical,
    shards: shardList(every, stages),
  };
  validatePlan(plan);
  return plan;
}

const STAGE_RANK: Readonly<Record<VerifyShard['stage'], number>> = {
  prerequisites: 0,
  verifications: 1,
  consumers: 2,
};

function shardOwners(
  plan: VerifyPlan,
  expected: ReadonlyMap<string, string>
): Map<string, number> {
  const owners = new Map<string, number>();
  for (const [index, shard] of plan.shards.entries()) {
    if (shard.index !== index) throw new Error('Invalid shard index');
    for (const task of shard.tasks) {
      if (owners.has(task.taskId) || expected.get(task.taskId) !== task.hash)
        throw new Error(`Duplicate or unknown shard task: ${task.taskId}`);
      owners.set(task.taskId, index);
    }
  }
  return owners;
}

function assertEstimates(plan: VerifyPlan): void {
  for (const task of plan.tasks)
    if (!Number.isFinite(task.seconds) || task.seconds <= 0)
      throw new Error(`Invalid task estimate: ${task.taskId}`);
}

type DependencyContext = {
  readonly owners: ReadonlyMap<string, number>;
  readonly plan: VerifyPlan;
  readonly byId: ReadonlyMap<string, VerifyTask>;
};

function isCrossShardDependency(
  dep: string,
  shard: VerifyShard,
  context: DependencyContext
): boolean {
  const owner = context.owners.get(dep);
  if (owner === undefined || owner === shard.index) return false;
  const ownerShard = present(
    context.plan.shards[owner],
    'plan.shards[owners.get(dep)]'
  );
  return (
    !transferable(dep, context.byId) ||
    STAGE_RANK[ownerShard.stage] >= STAGE_RANK[shard.stage]
  );
}

function assertShardDependencies(
  shard: VerifyShard,
  owners: ReadonlyMap<string, number>,
  plan: VerifyPlan,
  byId: ReadonlyMap<string, VerifyTask>
): void {
  const context: DependencyContext = { owners, plan, byId };
  for (const task of shard.tasks)
    for (const dep of task.dependencies)
      if (isCrossShardDependency(dep, shard, context))
        throw new Error(`Cross-shard dependency: ${task.taskId} -> ${dep}`);
}

export function validatePlan(plan: VerifyPlan): void {
  if (plan.version !== 2 || plan.shards.length < 1)
    throw new Error('Invalid Verify plan');
  const expected = new Map(plan.tasks.map((task) => [task.taskId, task.hash]));
  if (expected.size !== plan.tasks.length)
    throw new Error('Duplicate discovered task');
  const owners = shardOwners(plan, expected);
  assertEstimates(plan);
  if (owners.size !== expected.size) throw new Error('Omitted Verify task');
  for (const shard of plan.shards)
    if (!(shard.stage in STAGE_RANK))
      throw new Error('Unknown Verification stage');
  const byId = new Map(plan.tasks.map((task) => [task.taskId, task]));
  for (const shard of plan.shards)
    assertShardDependencies(shard, owners, plan, byId);
}

export function imbalance(values: readonly number[]): number {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return mean > 0 ? Math.max(...values) / mean - 1 : 0;
}

export function validateShardResult(
  shard: VerifyShard,
  results: readonly {
    readonly taskId: string;
    readonly hash: string;
    readonly passed: boolean;
    readonly interrupted?: boolean;
    readonly exitCode?: number;
  }[]
): void {
  const expected = new Map(shard.tasks.map((task) => [task.taskId, task.hash]));
  const seen = new Set<string>();
  for (const task of results) {
    if (seen.has(task.taskId))
      throw new Error(`Task ${task.taskId} was reported twice`);
    if (expected.get(task.taskId) !== task.hash)
      throw new Error(
        `Task ${task.taskId} ran with hash ${task.hash}, but the plan expected ${expected.get(task.taskId) ?? '(it is not in this shard)'}`
      );
    if (!task.passed)
      throw new Error(
        task.interrupted
          ? `Task ${task.taskId} never finished: the shard was stopped first`
          : `Task ${task.taskId} failed with exit code ${task.exitCode ?? 'unknown'}`
      );
    seen.add(task.taskId);
  }
  if (seen.size !== expected.size)
    throw new Error(
      `Incomplete shard result: ${expected.size - seen.size} planned task(s) have no result`
    );
}

export function taskWeight(task: VerifyTask): number {
  return task.hit ? 0 : task.seconds;
}
function unknown(task: VerifyTask): boolean {
  return !task.hit && task.durationSource !== 'history';
}

export function executes(shard: VerifyShard): boolean {
  return shard.tasks.some((task) => !task.hit);
}

function dedicatedSolver(shard: VerifyShard): boolean {
  const running = shard.tasks.filter((task) => !task.hit);
  return running.length > 0 && running.every((task) => solverTask(task.taskId));
}

export function planWarnings(plan: VerifyPlan): string[] {
  const running = plan.shards.filter(
    (shard) =>
      shard.stage === 'verifications' &&
      executes(shard) &&
      !dedicatedSolver(shard)
  );
  const lightest = Math.min(...running.map((shard) => shard.seconds));
  const verifications = running.filter(
    (shard) =>
      shard.seconds === lightest ||
      groups(shard.tasks).filter((group) => cost(group) > 0).length > 1
  );
  if (verifications.length === 0) return [];
  const values = verifications.map((shard) => shard.seconds);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const warnings: string[] = [];
  if (max > 0 && (min === 0 || max / min > 1.25))
    warnings.push(
      `Estimated max/min exceeds 1.25 (${min.toFixed(1)}s..${max.toFixed(1)}s)`
    );
  if (max > average * 1.2)
    warnings.push(
      `Heaviest shard exceeds average by more than 20% (${max.toFixed(1)}s / ${average.toFixed(1)}s)`
    );
  const counts = verifications.map(
    (shard) => shard.tasks.filter(unknown).length
  );
  const mean = counts.reduce((sum, value) => sum + value, 0) / counts.length;
  if (Math.max(...counts) > Math.max(Math.ceil(mean) + 1, mean * 1.25))
    warnings.push(
      `Unknown-duration tasks concentrated on one shard (${counts.join(', ')})`
    );
  return warnings;
}
