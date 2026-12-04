import { present } from '@pkgs/assert-root-shared-ts/present';
import type { ItfTrace } from '@pkgs/quint-shared-ts/itf';
import type {
  ModelParameters,
  TraceContext,
  TraceVariant,
} from '@pkgs/quint-shared-ts/registry';
import {
  replayCover,
  replaySelection,
} from '@pkgs/quint-shared-ts/replay-budget';
import { DEFAULT_REPLAY_TRACES } from '@pkgs/quint-shared-ts/wall';

export type TraceRun = { readonly variant?: TraceVariant };
export const ONCE: readonly TraceRun[] = [{}];

export function runContext(ctx: TraceContext, run: TraceRun): TraceContext {
  const variant = run.variant;
  if (variant === undefined) return ctx;
  return {
    ...ctx,
    variant,
    testId: `${ctx.testId}.${variant.id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
    title: `${ctx.title} [${variant.label}]`,
  };
}

export function runName(name: string, run: TraceRun): string {
  return run.variant === undefined ? name : `${name} [${run.variant.label}]`;
}

export function runObligation(id: string, run: TraceRun): string {
  return run.variant === undefined ? id : `${id} [${run.variant.id}]`;
}

export function runsOfTrace(
  i: number,
  runs: readonly TraceRun[],
  cover: ReadonlySet<number>
): readonly TraceRun[] {
  return runs.length <= 1 || cover.has(i)
    ? runs
    : [present(runs[i % runs.length], 'runs[i % runs.length]')];
}

export type TraceSlice = { readonly index: number; readonly count: number };

export function runInSlice(
  test: number,
  run: number,
  runCount: number,
  slice: TraceSlice
): boolean {
  return (test * runCount + run) % slice.count === slice.index;
}

export type ReplayPlan =
  | ReplayDrawPlan
  | {
      readonly seed: string;
      readonly instances: readonly {
        readonly parameters: ModelParameters;
        readonly plan: ReplayDrawPlan;
      }[];
    };

export type ReplayDrawPlan = {
  readonly seed: string;
  readonly traces: number;
  readonly cover: readonly number[];
  readonly replayed: readonly number[];
  readonly regressions: number;
  readonly determinism: boolean;
  readonly variants: number;
};

export type ReplayProfile = 'pr' | 'nightly';

export function sliceReplays(
  plan: ReplayPlan,
  profile: ReplayProfile,
  slice: TraceSlice
): number {
  if ('instances' in plan)
    return plan.instances.reduce(
      (count, instance) =>
        count + sliceDrawReplays(instance.plan, profile, slice),
      0
    );
  return sliceDrawReplays(plan, profile, slice);
}

function sliceDrawReplays(
  plan: ReplayDrawPlan,
  profile: ReplayProfile,
  slice: TraceSlice
): number {
  const runs: readonly TraceRun[] =
    plan.variants <= 1
      ? ONCE
      : Array.from({ length: plan.variants }, (_, index) => ({
          variant: { id: String(index), label: String(index) },
        }));
  const mine = (test: number, run: TraceRun): boolean =>
    runInSlice(test, runs.indexOf(run), runs.length, slice);
  return (
    tracesInSlice(plan, profile, runs, mine) +
    historiesInSlice(plan, runs, mine) +
    determinismInSlice(plan, runs, mine, slice)
  );
}

type Mine = (test: number, run: TraceRun) => boolean;

function tracesInSlice(
  plan: ReplayDrawPlan,
  profile: ReplayProfile,
  runs: readonly TraceRun[],
  mine: Mine
): number {
  const cover = new Set(plan.cover);
  const replayed = new Set(plan.replayed);
  let count = 0;
  for (let i = 0; i < plan.traces; i++) {
    if (profile === 'pr' && !replayed.has(i)) continue;
    count += runsOfTrace(i, runs, cover).filter((run) => mine(i, run)).length;
  }
  return count;
}

function historiesInSlice(
  plan: ReplayDrawPlan,
  runs: readonly TraceRun[],
  mine: Mine
): number {
  let count = 0;
  for (let i = 0; i < plan.regressions; i++)
    count += runs.filter((run) => mine(plan.traces + i, run)).length;
  return count;
}

function determinismInSlice(
  plan: ReplayDrawPlan,
  runs: readonly TraceRun[],
  mine: Mine,
  slice: TraceSlice
): number {
  if (!plan.determinism || plan.traces === 0) return 0;
  if (runs.length <= 1) return slice.index === 0 ? 2 : 0;
  const test = plan.traces + plan.regressions;
  return 2 * runs.filter((run) => mine(test, run)).length;
}

export function replayPlanOf(
  drawn: { readonly seed: string; readonly traces: readonly ItfTrace[] },
  binding: {
    readonly actions: Readonly<Record<string, unknown>>;
    readonly regressions?: readonly unknown[] | undefined;
    readonly fingerprint?: unknown;
  },
  runs: readonly TraceRun[]
): ReplayDrawPlan {
  const actions = Object.keys(binding.actions);
  const sorted = (positions: ReadonlySet<number>) =>
    [...positions].sort((a, b) => a - b);
  return {
    seed: drawn.seed,
    traces: drawn.traces.length,
    cover: sorted(replayCover(drawn.traces, actions)),
    replayed: sorted(
      replaySelection(drawn.traces, actions, DEFAULT_REPLAY_TRACES)
    ),
    regressions: binding.regressions?.length ?? 0,
    determinism: binding.fingerprint !== undefined,
    variants: runs.length,
  };
}
