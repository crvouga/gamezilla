import { present } from '@pkgs/assert-root-shared-ts/present';
import { isMergeableArgs, isRecord, spreadableArgs } from './args-merge';
import { disposeMonitors } from './checkpoint';
import { isRuntimeDef } from './define-runtime';
import type { CatalogAction } from './effect';
import { errorText } from './error-text';
import type { Gen } from './gen';
import { randomActions } from './random-actions';
import type { Recording, Step } from './recording';
import { parseRecording, RECORDING_VERSION } from './recording';
import type {
  ActionSlice,
  RuntimeOption,
  SystemCore as System,
} from './registry';
import { getSystemRegistry, resolveActions } from './registry';
import type { Rng } from './rng';
import { createRng } from './rng';
import type { RunHandle } from './run';
import { applyRecordedAction, openRun } from './run';
import type { RandomActionsReport, Run } from './run-types';

export class ExploreFailedError extends Error {
  readonly report: Report;
  constructor(report: Report) {
    super(
      `ExploreFailedError: ${report.failures.length} failure(s)${
        report.vacuity.length > 0
          ? `; vacuity: ${report.vacuity.join(',')}`
          : ''
      }`
    );
    this.name = 'ExploreFailedError';
    this.report = report;
  }
}

export type Report = {
  readonly ok: boolean;
  readonly episodes: number;
  readonly failures: readonly {
    readonly seed: number;
    readonly repro: Recording;
    readonly error: string;
  }[];
  readonly vacuity: readonly string[];
  readonly coverage: {
    readonly states: number;
    readonly actions: Readonly<Record<string, number>>;
  };
};

type Failure = Report['failures'][number];

export type ExploreOptions<S, Args = void> = {
  readonly runtime?: RuntimeOption;
  readonly actions?: ActionSlice<S>;
  readonly seed?: number;
  readonly args?: [Args] extends [void]
    ? undefined
    : Args | Partial<Args> | Gen<Args>;
  readonly episodes?: number;
  readonly steps?: number;
  readonly shrink?: boolean;
  readonly budgetMs?: number;
  readonly stopOnViolation?: boolean;
  readonly time?: {
    readonly weight: number;
    readonly minMs: number;
    readonly maxMs: number;
  };
};

const DEFAULT_CAMPAIGN_SEED = 424242;

function resolveRuntimeName<S>(
  system: System<S, unknown>,
  runtime: RuntimeOption | undefined
): string {
  if (isRuntimeDef(runtime)) return runtime.name;
  const registry = getSystemRegistry(system);
  return runtime ?? registry.defaultRuntimeName;
}

function mergeEpisodeArgs(defaults: unknown, overlay: unknown): unknown {
  if (overlay === undefined) return defaults;
  if (isMergeableArgs(defaults)) {
    return { ...defaults, ...spreadableArgs(overlay) };
  }
  return overlay;
}

function resolveEpisodeArgs<S, Args>(
  system: System<S, Args>,
  opts: ExploreOptions<S, Args>,
  rng: Rng
): unknown {
  const overlay = opts.args;
  if (typeof overlay === 'function') return overlay(rng);
  if (system.sample !== undefined && overlay === undefined) {
    return system.sample()(rng);
  }
  return mergeEpisodeArgs(system.args, overlay);
}

type EpisodeAcc = {
  readonly failures: Failure[];
  readonly obligationMisses: Map<string, number>;
  readonly allActions: Record<string, number>;
  readonly allStates: Set<string>;
};

function mergeCoverage(acc: EpisodeAcc, w: RandomActionsReport): void {
  for (const [k, v] of Object.entries(w.coverage.actions)) {
    acc.allActions[k] = (acc.allActions[k] ?? 0) + v;
  }
  for (const s of w.coverage.states) acc.allStates.add(s);
}

type EpisodeInput<S, Args> = {
  readonly system: System<S, Args>;
  readonly opts: ExploreOptions<S, Args>;
  readonly epSeed: number;
  readonly steps: number;
  readonly acc: EpisodeAcc;
  readonly episodeRng: Rng;
  readonly runtimeName: string;
  readonly runtimeOpt: RuntimeOption | undefined;
  readonly actions: readonly CatalogAction<S>[];
};

function episodeRecording<S, Args>(
  input: EpisodeInput<S, Args>,
  args: unknown,
  steps: readonly Step[]
): Recording {
  return {
    version: RECORDING_VERSION,
    seed: input.epSeed,
    args,
    steps,
    meta: { system: input.system.name, runtime: input.runtimeName },
  };
}

async function disposeSession<S>(s: Run<S>): Promise<string | undefined> {
  try {
    await s[Symbol.asyncDispose]();
    return undefined;
  } catch (e) {
    return errorText(e);
  }
}

function recordEndViolations<S, Args>(
  input: EpisodeInput<S, Args>,
  endViolations: readonly { readonly message: string }[],
  walk: RandomActionsReport
): void {
  for (const v of endViolations) {
    input.acc.failures.push({
      seed: input.epSeed,
      repro: episodeRecording(input, walk.args, walk.steps),
      error: v.message,
    });
  }
}

type ShrinkCtx<S> = {
  readonly system: System<S, unknown>;
  readonly runtime: RuntimeOption | undefined;
  readonly actions: readonly CatalogAction<S>[];
  readonly error: string;
};

async function recordWalkViolation<S, Args>(
  input: EpisodeInput<S, Args>,
  walk: RandomActionsReport
): Promise<void> {
  const error = present(walk.violations[0], 'w.violations[0]').error;
  let repro = episodeRecording(input, walk.args, walk.steps);
  if (input.opts.shrink !== false) {
    repro = await shrinkRepro(
      {
        system: input.system,
        runtime: input.opts.runtime,
        actions: input.actions,
        error,
      },
      repro
    );
  }
  input.acc.failures.push({ seed: input.epSeed, repro, error });
}

async function concludeEpisode<S, Args>(
  input: EpisodeInput<S, Args>,
  handle: RunHandle<S>,
  walk: RandomActionsReport
): Promise<'ok' | 'fail'> {
  mergeCoverage(input.acc, walk);
  for (const monitor of handle.internal.monitors) {
    if (monitor.checks === 0) {
      const name = monitor.property.name;
      input.acc.obligationMisses.set(
        name,
        (input.acc.obligationMisses.get(name) ?? 0) + 1
      );
    }
  }
  const endViolations = await disposeMonitors(
    handle.internal.monitors,
    handle.internal.surface
  );
  const disposeError = await disposeSession(handle.run);
  recordEndViolations(input, endViolations, walk);
  if (disposeError !== undefined) {
    input.acc.failures.push({
      seed: input.epSeed,
      repro: episodeRecording(input, walk.args, walk.steps),
      error: disposeError,
    });
  }
  if (walk.violations.length === 0) return 'ok';
  await recordWalkViolation(input, walk);
  return 'fail';
}

async function failEpisode<S, Args>(
  input: EpisodeInput<S, Args>,
  systemArgs: unknown,
  error: unknown,
  s: Run<S> | undefined
): Promise<'fail'> {
  input.acc.failures.push({
    seed: input.epSeed,
    repro: episodeRecording(input, systemArgs ?? null, []),
    error: errorText(error),
  });
  if (s !== undefined) {
    const disposeError = await disposeSession(s);
    if (disposeError !== undefined) {
      input.acc.failures.push({
        seed: input.epSeed,
        repro: episodeRecording(input, systemArgs ?? null, []),
        error: disposeError,
      });
    }
  }
  return 'fail';
}

async function scriptEpisode<S, Args>(
  input: EpisodeInput<S, Args>
): Promise<'ok' | 'fail'> {
  const systemArgs = resolveEpisodeArgs(
    input.system,
    input.opts,
    input.episodeRng
  );
  let handle: RunHandle<S> | undefined;
  try {
    handle = await openRun(input.system, {
      seed: input.epSeed,
      runtime: input.runtimeOpt,
      args: systemArgs,
    });
    const walk = await randomActions(handle.internal, {
      actions: input.actions,
      steps: input.steps,
      ...(input.opts.budgetMs !== undefined
        ? { budgetMs: input.opts.budgetMs }
        : {}),
      ...(input.opts.time !== undefined ? { time: input.opts.time } : {}),
      stopOnViolation: input.opts.stopOnViolation ?? true,
    });
    return await concludeEpisode(input, handle, walk);
  } catch (e) {
    return failEpisode(input, systemArgs, e, handle?.run);
  }
}

export async function explore<S, Args = void>(
  system: System<S, Args>,
  opts: ExploreOptions<S, Args> = {}
): Promise<Report> {
  const episodes = opts.episodes ?? 20;
  const steps = opts.steps ?? 40;
  const seed = opts.seed ?? DEFAULT_CAMPAIGN_SEED;
  const rng = createRng(seed);
  const runtimeName = resolveRuntimeName(system, opts.runtime);
  const properties = getSystemRegistry(system).properties;
  const actions = resolveActions(system, opts.actions);

  const acc: EpisodeAcc = {
    failures: [],
    obligationMisses: new Map(),
    allActions: {},
    allStates: new Set(),
  };
  for (const p of properties) {
    acc.obligationMisses.set(p.name, 0);
  }

  for (let ep = 0; ep < episodes; ep++) {
    const epSeed = Math.floor(rng.next() * 1_000_000_000);
    const status = await scriptEpisode({
      system,
      opts,
      epSeed,
      steps,
      acc,
      episodeRng: createRng(`${String(seed)}:ep:${ep}`),
      runtimeName,
      runtimeOpt: opts.runtime,
      actions,
    });
    if (status === 'fail') break;
  }

  const vacuity = [...acc.obligationMisses.entries()]
    .filter(([, n]) => n === episodes)
    .map(([name]) => name);

  const report: Report = {
    ok: acc.failures.length === 0 && vacuity.length === 0,
    episodes,
    failures: acc.failures,
    vacuity,
    coverage: { states: acc.allStates.size, actions: acc.allActions },
  };

  if (!report.ok) throw new ExploreFailedError(report);
  return report;
}

async function deltaDebugSteps<S>(
  ctx: ShrinkCtx<S>,
  repro: Recording,
  steps: Step[]
): Promise<Step[]> {
  let cur = steps;
  let changed = true;
  for (
    let round = 0;
    round < steps.length && changed && cur.length > 1;
    round++
  ) {
    changed = false;
    const mid = Math.ceil(cur.length / 2);
    for (const part of [cur.slice(0, mid), cur.slice(mid)]) {
      if (part.length === 0 || part.length === cur.length) continue;
      if (await fails(ctx, { ...repro, steps: part })) {
        cur = part;
        changed = true;
        break;
      }
    }
  }
  return cur;
}

function minifyJsonValue(v: unknown): unknown {
  if (typeof v === 'number') return 0;
  if (typeof v === 'string') return '';
  if (typeof v === 'boolean') return false;
  if (Array.isArray(v)) return [];
  if (v !== null && typeof v === 'object') return {};
  return v;
}

async function shrinkSystemArgs<S>(
  ctx: ShrinkCtx<S>,
  repro: Recording,
  steps: Step[]
): Promise<unknown> {
  const args = repro.args;
  if (!isRecord(args)) return args;
  const obj = { ...args };
  for (const key of Object.keys(obj)) {
    const trial = { ...obj, [key]: minifyJsonValue(obj[key]) };
    if (await fails(ctx, { ...repro, args: trial, steps })) {
      obj[key] = trial[key];
    }
  }
  return obj;
}

async function shrinkStepArgs<S>(
  ctx: ShrinkCtx<S>,
  repro: Recording,
  steps: Step[],
  systemArgs: unknown
): Promise<Step[]> {
  const shrunkSteps: Step[] = [];
  for (const c of steps) {
    const stepArgs = c.args.map((a) => a);
    for (let i = 0; i < stepArgs.length; i++) {
      const trial = stepArgs.slice();
      trial[i] = minifyJsonValue(stepArgs[i]);
      const trialSteps = [
        ...shrunkSteps,
        { action: c.action, args: trial },
        ...steps.slice(shrunkSteps.length + 1),
      ];
      if (await fails(ctx, { ...repro, args: systemArgs, steps: trialSteps })) {
        stepArgs[i] = trial[i];
      }
    }
    shrunkSteps.push({ action: c.action, args: stepArgs });
  }
  return shrunkSteps;
}

async function shrinkRepro<S>(
  ctx: ShrinkCtx<S>,
  repro: Recording
): Promise<Recording> {
  const steps = await deltaDebugSteps(ctx, repro, repro.steps.slice());
  const systemArgs = await shrinkSystemArgs(ctx, repro, steps);
  const shrunkSteps = await shrinkStepArgs(ctx, repro, steps, systemArgs);
  return { ...repro, args: systemArgs, steps: shrunkSteps };
}

const PROPERTY_VIOLATION_PREFIX = /^PropertyViolation: ([^ ]+) at /;

function sameFailure(original: string, candidate: string): boolean {
  const property = PROPERTY_VIOLATION_PREFIX.exec(original)?.[1];
  if (property === undefined) return true;
  return PROPERTY_VIOLATION_PREFIX.exec(candidate)?.[1] === property;
}

async function fails<S>(ctx: ShrinkCtx<S>, repro: Recording): Promise<boolean> {
  try {
    const r = await replay(ctx.system, repro, {
      ...(ctx.runtime !== undefined ? { runtime: ctx.runtime } : {}),
      actions: ctx.actions,
    });
    if (r.ok) return false;
    return r.failures.some((f) => sameFailure(ctx.error, f.error));
  } catch {
    return false;
  }
}

export type ReplayOptions<S> = {
  readonly runtime?: RuntimeOption;
  readonly actions?: ActionSlice<S>;
};

function toRepro<S, Args>(
  system: System<S, Args>,
  input: Recording | RandomActionsReport | string
): Recording {
  if (typeof input === 'string') return parseRecording(input);
  if ('version' in input) return input;
  return {
    version: RECORDING_VERSION,
    seed: 0,
    args: input.args,
    steps: input.steps,
    meta: { system: system.name },
  };
}

function replayFailure(repro: Recording, error: string): Failure {
  return {
    seed: typeof repro.seed === 'number' ? repro.seed : 0,
    repro,
    error,
  };
}

async function applyRecordedStep<S>(
  handle: RunHandle<S>,
  step: Step,
  actionByName: ReadonlyMap<string, CatalogAction<S>>
): Promise<void> {
  if (step.action === 'elapse') {
    await handle.run.advanceTime(Number(step.args[0] ?? 0));
    return;
  }
  const action = actionByName.get(step.action);
  if (action === undefined) {
    throw new Error(`replay: unknown action '${step.action}'`);
  }
  await applyRecordedAction(handle.internal, action, step.args);
}

export async function replay<S, Args = void>(
  system: System<S, Args>,
  input: Recording | RandomActionsReport | string,
  opts: ReplayOptions<S> = {}
): Promise<Report> {
  const repro = toRepro(system, input);
  const actions =
    opts.actions === undefined
      ? getSystemRegistry(system).actions
      : resolveActions(system, opts.actions);
  const runtime = opts.runtime ?? repro.meta.runtime;
  const actionByName = new Map(
    actions.map((a): [string, CatalogAction<S>] => [a.name, a])
  );

  const handle = await openRun(system, {
    seed: repro.seed,
    runtime,
    args: repro.args ?? undefined,
  });

  const failures: Failure[] = [];
  try {
    for (const step of repro.steps) {
      await applyRecordedStep(handle, step, actionByName);
    }
  } catch (e) {
    failures.push(replayFailure(repro, errorText(e)));
  }
  const disposeError = await disposeSession(handle.run);
  if (disposeError !== undefined) {
    failures.push(replayFailure(repro, disposeError));
  }

  return {
    ok: failures.length === 0,
    episodes: 1,
    failures,
    vacuity: [],
    coverage: { states: 0, actions: {} },
  };
}
