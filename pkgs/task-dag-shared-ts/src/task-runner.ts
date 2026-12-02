import type { ITask, ITaskRunner, TaskWrapper } from './interface';

export interface TaskRunnerOptions {
  wrap?: TaskWrapper;
}

type TaskError = { id: string; error: unknown };

type RunnableTask = ITask<unknown> & {
  execute(wrap?: TaskWrapper): Promise<void>;
};

type TaskMap = Map<string, RunnableTask>;

type Color = 'white' | 'gray' | 'black';

type DfsFrame = {
  readonly id: string;
  readonly deps: ITask<unknown>[];
  next: number;
};

export class TaskRunner implements ITaskRunner {
  private readonly wrap: TaskWrapper | undefined;

  constructor(opts?: TaskRunnerOptions) {
    this.wrap = opts?.wrap;
  }

  async run(tasks: Iterable<ITask<unknown>>): Promise<void> {
    const all = collectTasks(tasks);
    this.validateDeps(all);
    this.detectCycles(all);

    const state: SchedulerState = {
      completed: new Set<string>(),
      failed: new Set<string>(),
      running: new Map<string, Promise<void>>(),
      remaining: new Set(all.keys()),
      errors: [],
    };

    await this.schedule(all, state);

    if (state.errors.length > 0) {
      await Promise.allSettled(state.running.values());
      throwAggregateOrSingle(state.errors);
    }
  }

  private async schedule(all: TaskMap, state: SchedulerState): Promise<void> {
    // Every pass that does not return awaits a race that settles at least one
    // running task, and each task runs once, so `all.size` awaits suffice.
    const limit = all.size + 1;
    for (let step = 0; step < limit; step++) {
      if (state.remaining.size === 0 && state.running.size === 0) return;
      this.skipFailedDescendants(all, state);
      this.launchReadyTasks(all, state);
      if (state.running.size === 0) return;
      await Promise.race(state.running.values());
    }
    throw new Error('Task scheduler exceeded its progress bound');
  }

  private skipFailedDescendants(all: TaskMap, state: SchedulerState): void {
    const toSkip: string[] = [];
    for (const id of state.remaining) {
      if (hasFailedDep(all, id, state.failed)) toSkip.push(id);
    }
    for (const id of toSkip) {
      state.remaining.delete(id);
      state.failed.add(id);
    }
  }

  private launchReadyTasks(all: TaskMap, state: SchedulerState): void {
    const launched: string[] = [];
    for (const id of state.remaining) {
      if (!isReady(all, id, state.completed)) continue;
      launched.push(id);
      state.running.set(id, this.executeTask(taskIn(all, id), id, state));
    }
    for (const id of launched) state.remaining.delete(id);
  }

  private executeTask(
    task: RunnableTask,
    id: string,
    state: SchedulerState
  ): Promise<void> {
    return task
      .execute(this.wrap)
      .then(() => {
        state.completed.add(id);
      })
      .catch((e: unknown) => {
        state.failed.add(id);
        state.errors.push({ id, error: e });
      })
      .finally(() => {
        state.running.delete(id);
      });
  }

  private validateDeps(all: TaskMap): void {
    for (const [id, task] of all) {
      for (const dep of task.deps) {
        if (!all.has(dep.id)) {
          throw new Error(
            `Task "${id}" depends on "${dep.id}" which is not in the task set`
          );
        }
      }
    }
  }

  private detectCycles(all: TaskMap): void {
    const color = new Map<string, Color>();
    for (const id of all.keys()) color.set(id, 'white');
    // Each push or pop is one step, and each dependency edge is examined once.
    const limit = all.size + countEdges(all) + 1;
    for (const id of all.keys()) {
      if (color.get(id) === 'white') walkFrom(all, color, id, limit);
    }
  }
}

type SchedulerState = {
  completed: Set<string>;
  failed: Set<string>;
  running: Map<string, Promise<void>>;
  remaining: Set<string>;
  errors: TaskError[];
};

function isRunnableTask(task: ITask<unknown>): task is RunnableTask {
  return 'execute' in task && typeof task.execute === 'function';
}

function collectTasks(tasks: Iterable<ITask<unknown>>): TaskMap {
  const all: TaskMap = new Map();
  for (const t of tasks) {
    if (all.has(t.id)) {
      throw new Error(`Duplicate task id: "${t.id}"`);
    }
    if (!isRunnableTask(t)) {
      throw new Error(`Task "${t.id}" cannot be run by TaskRunner`);
    }
    all.set(t.id, t);
  }
  return all;
}

function taskIn(all: TaskMap, id: string): RunnableTask {
  const task = all.get(id);
  if (task === undefined) {
    throw new Error(`Task "${id}" is missing from the task set`);
  }
  return task;
}

function countEdges(all: TaskMap): number {
  let edges = 0;
  for (const task of all.values()) edges += task.deps.size;
  return edges;
}

function openFrame(
  id: string,
  task: ITask<unknown>,
  color: Map<string, Color>
): DfsFrame {
  color.set(id, 'gray');
  return { id, deps: Array.from(task.deps), next: 0 };
}

function cyclePath(stack: readonly DfsFrame[], depId: string): string[] {
  const ids = stack.map((frame) => frame.id);
  return [...ids.slice(ids.indexOf(depId)), depId];
}

function enterDep(
  all: TaskMap,
  color: Map<string, Color>,
  stack: DfsFrame[],
  depId: string
): void {
  const c = color.get(depId);
  if (c === undefined) throw new Error(`no color recorded for "${depId}"`);
  if (c === 'gray') {
    throw new Error(`Cycle detected: ${cyclePath(stack, depId).join(' → ')}`);
  }
  if (c === 'white') {
    stack.push(openFrame(depId, taskIn(all, depId), color));
  }
}

// Iterative depth-first search: the stack holds the current dependency path.
function walkFrom(
  all: TaskMap,
  color: Map<string, Color>,
  root: string,
  limit: number
): void {
  const stack: DfsFrame[] = [openFrame(root, taskIn(all, root), color)];
  for (let step = 0; step < limit; step++) {
    const frame = stack.at(-1);
    if (frame === undefined) return;
    if (frame.next === frame.deps.length) {
      color.set(frame.id, 'black');
      stack.pop();
    } else {
      const dep = frame.deps[frame.next];
      if (dep === undefined) throw new Error(`no dependency at ${frame.next}`);
      frame.next++;
      enterDep(all, color, stack, dep.id);
    }
  }
  throw new Error(`Cycle detection exceeded its step bound at "${root}"`);
}

function isReady(all: TaskMap, id: string, completed: Set<string>): boolean {
  const task = taskIn(all, id);
  for (const dep of task.deps) {
    if (!completed.has(dep.id)) return false;
  }
  return true;
}

function hasFailedDep(all: TaskMap, id: string, failed: Set<string>): boolean {
  const task = taskIn(all, id);
  for (const dep of task.deps) {
    if (failed.has(dep.id)) return true;
  }
  return false;
}

function throwAggregateOrSingle(errors: TaskError[]): never {
  const [first, ...rest] = errors;
  if (first !== undefined && rest.length === 0) {
    const e = first.error;
    throw e instanceof Error ? e : new Error(String(e));
  }
  throw new AggregateError(
    errors.map((e) =>
      e.error instanceof Error ? e.error : new Error(String(e.error))
    ),
    `${errors.length} task(s) failed: ${errors.map((e) => e.id).join(', ')}`
  );
}
