import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { ITask } from '@pkgs/task-dag-shared-ts/interface';
import { Task } from '@pkgs/task-dag-shared-ts/task';
import { TaskRunner } from '@pkgs/task-dag-shared-ts/task-runner';
import fc from 'fast-check';

type Graph = { readonly n: number; readonly deps: readonly number[][] };

const arbGraph = (): fc.Arbitrary<Graph> =>
  fc.integer({ min: 1, max: 7 }).chain((n) =>
    fc
      .array(fc.uniqueArray(fc.nat({ max: n - 1 }), { maxLength: n }), {
        minLength: n,
        maxLength: n,
      })
      .map((deps) => ({ n, deps }))
  );

const arbDag = (): fc.Arbitrary<Graph> =>
  arbGraph().map((g) => ({
    n: g.n,
    deps: g.deps.map((ds, i) => ds.filter((d) => d < i)),
  }));

function entryAt<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined)
    throw new Error(`expected an entry at index ${index}`);
  return item;
}

function hasAnyDependency(g: Graph): boolean {
  return g.deps.some((ds) => ds.length > 0);
}

function tasksExcept<T>(tasks: readonly T[], index: number): T[] {
  return tasks.filter((_, i) => i !== index);
}

function countEdges(g: Graph): number {
  return g.deps.flat().length;
}

// Kahn-style model: each productive pass removes at least one node, so
// `g.n + 1` passes are enough to reach a fixed point.
function hasCycleModel(g: Graph): boolean {
  const remaining = new Set(Array.from({ length: g.n }, (_, i) => i));
  for (let pass = 0; pass <= g.n; pass++) {
    let progressed = false;
    for (const i of remaining) {
      if (entryAt(g.deps, i).every((d) => !remaining.has(d))) {
        remaining.delete(i);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  return remaining.size > 0;
}

// Each node is added once and contributes its deps once, so the stack
// receives at most `2 * edges` pops before it drains.
function ancestors(g: Graph, i: number): Set<number> {
  const out = new Set<number>();
  const stack = [...entryAt(g.deps, i)];
  const limit = 2 * countEdges(g) + 1;
  for (let step = 0; step < limit && stack.length > 0; step++) {
    const d = stack.pop();
    if (d === undefined) throw new Error('expected a pending dependency');
    if (out.has(d)) continue;
    out.add(d);
    stack.push(...entryAt(g.deps, d));
  }
  return out;
}

async function yieldTimes(count: number): Promise<void> {
  for (let k = 0; k < count; k++) await Promise.resolve();
}

type Harness = {
  readonly tasks: Task<number>[];
  readonly log: string[];
};

function buildTasks(
  g: Graph,
  delays: readonly number[],
  failing: ReadonlySet<number> = new Set()
): Harness {
  const log: string[] = [];
  const tasks = Array.from(
    { length: g.n },
    (_, i) =>
      new Task<number>(`t${i}`, async () => {
        log.push(`start:${i}`);
        await yieldTimes(delays[i] ?? 0);
        log.push(`end:${i}`);
        if (failing.has(i)) throw new Error(`fail:${i}`);
        return i * 10;
      })
  );
  g.deps.forEach((ds, i) => {
    entryAt(tasks, i).dependsOn(...ds.map((d) => entryAt(tasks, d)));
  });
  return { tasks, log };
}

function permute<T>(items: readonly T[], keys: readonly number[]): T[] {
  return items
    .map((item, i) => ({ item, key: keys[i] ?? 0, i }))
    .sort((a, b) => a.key - b.key || a.i - b.i)
    .map((x) => x.item);
}

// Resolves with the rejection value, or null when the run succeeds.
function outcomeOf(run: Promise<void>): Promise<unknown> {
  return run.then(
    () => null,
    (e: unknown) => e
  );
}

function errorMessage(outcome: unknown): string {
  return outcome instanceof Error
    ? outcome.message
    : `not an Error: ${String(outcome)}`;
}

const arbDelays = fc.array(fc.nat({ max: 4 }), { minLength: 7, maxLength: 7 });
const arbOrderKeys = fc.array(fc.nat({ max: 100 }), {
  minLength: 7,
  maxLength: 7,
});

async function checkTopologicalExecution(
  g: Graph,
  delays: readonly number[],
  orderKeys: readonly number[]
): Promise<void> {
  const { tasks, log } = buildTasks(g, delays);
  const wrapped: string[] = [];
  const runner = new TaskRunner({
    wrap: (task, fn) => {
      wrapped.push(task.id);
      return fn();
    },
  });
  await runner.run(permute(tasks, orderKeys));

  for (let i = 0; i < g.n; i++) {
    expect(log.filter((e) => e === `start:${i}`)).toHaveLength(1);
    expect(entryAt(tasks, i).result).toBe(i * 10);
    expectDepsFinishedFirst(g, log, i);
  }
  expect([...wrapped].sort()).toEqual(tasks.map((t) => t.id).sort());
}

function expectDepsFinishedFirst(g: Graph, log: string[], i: number): void {
  const started = log.indexOf(`start:${i}`);
  for (const d of entryAt(g.deps, i)) {
    expect(log.indexOf(`end:${d}`)).toBeLessThan(started);
  }
}

async function checkCycleAgreement(
  g: Graph,
  orderKeys: readonly number[]
): Promise<void> {
  const { tasks, log } = buildTasks(g, []);
  const outcome = await outcomeOf(
    new TaskRunner().run(permute(tasks, orderKeys))
  );
  if (hasCycleModel(g)) {
    expect(outcome).toBeInstanceOf(Error);
    expect(errorMessage(outcome)).toStartWith('Cycle detected: ');
    expect(log).toEqual([]);
  } else {
    expect(outcome).toBeNull();
  }
}

async function checkFailurePropagation(
  g: Graph,
  delays: readonly number[],
  failingRaw: readonly number[]
): Promise<void> {
  const failing = new Set(failingRaw.filter((i) => i < g.n));
  const { tasks, log } = buildTasks(g, delays, failing);
  const outcome = await outcomeOf(new TaskRunner().run(tasks));

  const shouldRun = (i: number): boolean =>
    [...ancestors(g, i)].every((a) => !failing.has(a));
  const failedRuns: string[] = [];
  for (let i = 0; i < g.n; i++) {
    const ran = log.includes(`start:${i}`);
    expect(ran).toBe(shouldRun(i));
    if (ran && failing.has(i)) failedRuns.push(`fail:${i}`);
  }
  expectFailureOutcome(outcome, failedRuns);
}

function expectFailureOutcome(outcome: unknown, failedRuns: string[]): void {
  if (failedRuns.length === 0) {
    expect(outcome).toBeNull();
  } else if (failedRuns.length === 1) {
    expect(errorMessage(outcome)).toBe(entryAt(failedRuns, 0));
  } else {
    expect(outcome).toBeInstanceOf(AggregateError);
    const messages =
      outcome instanceof AggregateError
        ? outcome.errors.map((e: unknown) => errorMessage(e))
        : [];
    expect(messages.sort()).toEqual(failedRuns.sort());
  }
}

describe('TaskRunner properties', () => {
  test('DAG: every task runs exactly once, after all of its deps finished', async () => {
    await assertProperty(
      'topological execution',
      fc.asyncProperty(
        arbDag(),
        arbDelays,
        arbOrderKeys,
        checkTopologicalExecution
      )
    );
  });

  test('cycle detected iff the graph has a cycle (Kahn model); nothing runs on a cycle', async () => {
    await assertProperty(
      'cycle detection agrees with model',
      fc.asyncProperty(arbGraph(), arbOrderKeys, checkCycleAgreement)
    );
  });

  test('a task runs iff none of its transitive deps failed; errors match the failing runs', async () => {
    await assertProperty(
      'failure propagation',
      fc.asyncProperty(
        arbDag(),
        arbDelays,
        fc.uniqueArray(fc.nat({ max: 6 }), { maxLength: 3 }),
        checkFailurePropagation
      )
    );
  });

  test('a dependency outside the task set is rejected before anything runs', async () => {
    await assertProperty(
      'missing dependency',
      fc.asyncProperty(arbDag().filter(hasAnyDependency), async (g) => {
        const { tasks, log } = buildTasks(g, []);
        const [missing] = g.deps.flat();
        if (missing === undefined) throw new Error('expected a dependency');
        const subset = tasksExcept(tasks, missing);
        await expect(new TaskRunner().run(subset)).rejects.toThrow(
          'which is not in the task set'
        );
        expect(log).toEqual([]);
      })
    );
  });

  test('duplicate task ids are rejected', async () => {
    await assertProperty(
      'duplicate ids',
      fc.asyncProperty(fc.string({ maxLength: 6 }), async (id) => {
        const a: ITask<unknown> = new Task(id, async () => 1);
        const b: ITask<unknown> = new Task(id, async () => 2);
        await expect(new TaskRunner().run([a, b])).rejects.toThrow(
          `Duplicate task id: "${id}"`
        );
      })
    );
  });
});
