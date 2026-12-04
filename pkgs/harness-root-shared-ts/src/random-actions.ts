import { present } from '@pkgs/assert-root-shared-ts/present';
import { checkpoint } from './checkpoint';
import type { AppliedAction, CatalogAction } from './effect';
import { ACTION_TAG } from './effect';
import { errorText } from './error-text';
import { fingerprint } from './fingerprint';
import { popMemoFrame, pushMemoFrame } from './memo';
import { resolveActions } from './registry';
import type { Rng } from './rng';
import type {
  RandomActionsOptions,
  RandomActionsReport,
  RunInternal,
} from './run-types';

type TimeOption<S> = RandomActionsOptions<S>['time'];

type Cand<S> = {
  readonly action: CatalogAction<S>;
  readonly weight: number;
  readonly kind: 'action' | 'elapse';
  readonly elapseMs?: number;
};

type ProbedAction<S> = {
  readonly action: CatalogAction<S>;
  readonly weight: number | undefined;
};

type WalkStep = 'continue' | 'stop' | 'done';

type WalkAccumulator = {
  readonly actionCounts: Record<string, number>;
  readonly states: Set<string>;
  readonly violations: { error: string }[];
};

type WalkContext<S> = {
  readonly internal: RunInternal<S>;
  readonly catalog: readonly CatalogAction<S>[];
  readonly walkRng: Rng;
  readonly budgetMs: number | undefined;
  readonly time: TimeOption<S>;
  readonly stopOnViolation: boolean;
  readonly clockNow: () => number;
  readonly t0: number;
  readonly acc: WalkAccumulator;
};

function pickWeighted<T extends { weight: number }>(
  items: readonly T[],
  next: () => number
): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = next() * total;
  for (const item of items) {
    r -= item.weight;
    if (r < 0) return item;
  }
  return present(items[items.length - 1], 'items[items.length - 1]');
}

function normalizeArgs(drawn: unknown): readonly unknown[] {
  if (Array.isArray(drawn)) return drawn;
  return [drawn];
}

function budgetExceeded(
  clockNow: () => number,
  t0: number,
  budgetMs: number | undefined
): boolean {
  if (budgetMs === undefined) return false;
  return clockNow() - t0 > budgetMs;
}

async function enabledWeight<S>(
  action: CatalogAction<S>,
  surface: S
): Promise<number | undefined> {
  if (!(await action.enabled(surface))) return undefined;
  const weight = await action.weight(surface);
  return weight > 0 ? weight : undefined;
}

async function probeCatalog<S>(
  catalog: readonly CatalogAction<S>[],
  surface: S
): Promise<ProbedAction<S>[]> {
  pushMemoFrame();
  try {
    const probed: ProbedAction<S>[] = [];
    for (const action of catalog) {
      probed.push({ action, weight: await enabledWeight(action, surface) });
    }
    return probed;
  } finally {
    popMemoFrame();
  }
}

function elapseCandidate<S>(
  time: NonNullable<TimeOption<S>>,
  ms: number,
  advanceTime: (ms: number) => Promise<void>
): Cand<S> {
  const action: CatalogAction<S> = {
    [ACTION_TAG]: true,
    name: 'elapse',
    enabled: () => true,
    weight: () => time.weight,
    args: undefined,
    sample: undefined,
    pool: true,
    act: async () => {
      await advanceTime(ms);
    },
    is: (candidate): candidate is AppliedAction<unknown[]> =>
      candidate !== null && candidate.name === 'elapse',
  };
  return {
    action,
    weight: time.weight,
    kind: 'elapse',
    elapseMs: ms,
  };
}

function collectEnabled<S>(
  probed: readonly ProbedAction<S>[],
  time: TimeOption<S>,
  next: () => number,
  advanceTime: (ms: number) => Promise<void>
): Cand<S>[] {
  const enabled: Cand<S>[] = [];
  for (const { action, weight } of probed) {
    if (weight !== undefined) enabled.push({ action, weight, kind: 'action' });
  }
  if (time === undefined || time.weight <= 0) return enabled;
  const span = Math.max(0, time.maxMs - time.minMs);
  const ms = time.minMs + Math.floor(next() * (span + 1));
  enabled.push(elapseCandidate(time, ms, advanceTime));
  return enabled;
}

async function sampleArgs<S>(
  picked: Cand<S>,
  surface: S,
  fork: (name: string) => Rng,
  count: number
): Promise<readonly unknown[]> {
  if (picked.kind === 'elapse')
    return [present(picked.elapseMs, 'picked.elapseMs')];
  if (picked.action.sample === undefined) return [];
  const gen = await picked.action.sample(surface);
  return normalizeArgs(gen(fork(`args:${picked.action.name}:${count}`)));
}

async function applyPicked<S>(args: {
  readonly internal: RunInternal<S>;
  readonly picked: Cand<S>;
  readonly applyArgs: readonly unknown[];
  readonly acc: WalkAccumulator;
  readonly stopOnViolation: boolean;
}): Promise<'continue' | 'stop'> {
  const { internal, picked, applyArgs, acc } = args;
  const actionName = picked.action.name;
  internal.step += 1;
  try {
    const result = await checkpoint({
      actionName,
      applyArgs,
      act: (s, ...a) => picked.action.act(s, ...a),
      surface: internal.surface,
      waitForIdle: () => internal.session.waitForIdle(),
      monitors: internal.monitors,
      t: internal.step,
    });
    internal.transitions.push(result.transition);
    internal.steps.push(result.step);
    acc.actionCounts[actionName] = (acc.actionCounts[actionName] ?? 0) + 1;
    acc.states.add(fingerprint(result.transition.after));
    if (result.violations.length > 0) {
      acc.violations.push({
        error: present(result.violations[0], 'result.violations[0]').message,
      });
      if (args.stopOnViolation) return 'stop';
    }
  } catch (e) {
    internal.steps.push({ action: actionName, args: applyArgs });
    acc.violations.push({ error: errorText(e) });
    if (args.stopOnViolation) return 'stop';
  }
  return 'continue';
}

async function walkOnce<S>(
  walk: WalkContext<S>,
  count: number
): Promise<WalkStep> {
  if (budgetExceeded(walk.clockNow, walk.t0, walk.budgetMs)) return 'done';

  const probed = await probeCatalog(walk.catalog, walk.internal.surface);
  const enabled = collectEnabled(
    probed,
    walk.time,
    () => walk.walkRng.next(),
    (ms) => walk.internal.session.advanceTime(ms)
  );
  if (enabled.length === 0) return 'done';

  const picked = pickWeighted(enabled, () => walk.walkRng.next());
  const applyArgs = await sampleArgs(
    picked,
    walk.internal.surface,
    (name) => walk.walkRng.fork(name),
    count
  );
  return applyPicked({
    internal: walk.internal,
    picked,
    applyArgs,
    acc: walk.acc,
    stopOnViolation: walk.stopOnViolation,
  });
}

export async function randomActions<S>(
  internal: RunInternal<S>,
  opts: RandomActionsOptions<S> = {}
): Promise<RandomActionsReport> {
  const maxSteps = opts.steps ?? 40;
  const walkRng = internal.rng.fork('randomActions');
  const clockNow = () => internal.session.ports.clock.now();
  const t0 = clockNow();
  const catalog = resolveActions(internal.system, opts.actions);

  const walk: WalkContext<S> = {
    internal,
    catalog,
    walkRng,
    budgetMs: opts.budgetMs,
    time: opts.time,
    stopOnViolation: opts.stopOnViolation ?? true,
    clockNow,
    t0,
    acc: { actionCounts: {}, states: new Set<string>(), violations: [] },
  };

  let count = 0;
  for (let index = 0; index < maxSteps; index += 1) {
    const outcome = await walkOnce(walk, count);
    if (outcome !== 'continue') break;
    count += 1;
  }

  return {
    count,
    steps: internal.steps.slice(),
    transitions: internal.transitions.slice(),
    args: internal.args,
    coverage: { states: walk.acc.states, actions: walk.acc.actionCounts },
    violations: walk.acc.violations,
  };
}
