import { present } from '@pkgs/assert-root-shared-ts/present';
import { isMergeableArgs, spreadableArgs } from './args-merge';
import type { MonitorState } from './checkpoint';
import {
  assertProperty,
  bootMonitors,
  checkpoint,
  disposeMonitors,
  observeRead,
  resumeMonitors,
} from './checkpoint';
import type { CatalogAction, Read } from './effect';
import { popMemoFrame, pushMemoFrame } from './memo';
import { ActionNotEnabled } from './probe';
import type { RuntimeOption, SystemCore as System } from './registry';
import { getSystemRegistry, resolveRuntime } from './registry';
import type { Rng } from './rng';
import type { Run, RunInternal } from './run-types';
import type { Session } from './runtime-types';

type ArgsOption<Args> = [Args] extends [void]
  ? { readonly args?: undefined }
  : { readonly args?: Partial<Args> };

export type RunOptions<_S, Args = void> = {
  readonly seed: number | bigint | string;
  readonly runtime?: RuntimeOption;
} & ArgsOption<Args>;

export type OpenRunRequest = {
  readonly seed: number | bigint | string;
  readonly runtime: RuntimeOption | undefined;
  readonly args: unknown;
};

const ELAPSE_ACTION = 'elapse';
const DEFAULT_POLL_MS = 50;
const DEFAULT_UNTIL_MAX_MS = 5_000;

function mergeArgs(defaults: unknown, overlay: unknown): unknown {
  if (isMergeableArgs(defaults)) {
    return { ...defaults, ...spreadableArgs(overlay) };
  }
  return overlay !== undefined ? overlay : defaults;
}

function resolveApplyArgs<S>(
  action: CatalogAction<S>,
  applyArgs: readonly unknown[]
): readonly unknown[] {
  if (applyArgs.length > 0) return applyArgs;
  if (action.args !== undefined) return action.args;
  return [];
}

async function runCheckpoint<S>(
  internal: RunInternal<S>,
  actionName: string,
  applyArgs: readonly unknown[],
  act: (s: S, ...a: unknown[]) => unknown | Promise<unknown>
): Promise<void> {
  internal.step += 1;
  const result = await checkpoint({
    actionName,
    applyArgs,
    act,
    surface: internal.surface,
    waitForIdle: () => internal.session.waitForIdle(),
    monitors: internal.monitors,
    t: internal.step,
  });
  internal.transitions.push(result.transition);
  internal.steps.push(result.step);
  if (result.violations.length > 0)
    throw present(result.violations[0], 'result.violations[0]');
}

function boundedPollCount(durationMs: number, stepMs: number): number {
  if (!(stepMs > 0) || !Number.isFinite(durationMs)) {
    throw new RangeError(
      `poll needs a positive stepMs and a finite duration; got stepMs ${String(stepMs)} and duration ${String(durationMs)}`
    );
  }
  return Math.max(0, Math.ceil(durationMs / stepMs));
}

async function runUntil<S, T>(
  s: Run<S>,
  read: Read<S, [], T>,
  starvedAdvances: () => number,
  opts?: {
    readonly maxMs?: number;
    readonly stepMs?: number;
    readonly pred?: (t: T) => boolean;
  }
): Promise<T> {
  const maxMs = opts?.maxMs ?? DEFAULT_UNTIL_MAX_MS;
  const stepMs = opts?.stepMs ?? DEFAULT_POLL_MS;
  const pred = opts?.pred ?? ((t: unknown) => Boolean(t));
  const pollLimit = 2 * boundedPollCount(maxMs, stepMs) + 2;
  let waited = 0;
  let granted = 0;
  let lastValue: unknown;
  for (let poll = 0; poll < pollLimit; poll++) {
    const value = await s.read(read);
    lastValue = value;
    if (pred(value)) return value;
    if (waited >= maxMs) break;
    const starvedBefore = starvedAdvances();
    await s.advanceTime(stepMs);
    const starved = starvedAdvances() > starvedBefore;
    if (starved && granted < maxMs) {
      granted += stepMs;
      continue;
    }
    waited += stepMs;
  }
  throw new Error(
    `until: predicate not met within ${String(maxMs)}ms of virtual time ` +
      `(${String(Math.round(maxMs / stepMs))} polls); last value: ${describeValue(lastValue)}`
  );
}

function describeValue(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value).slice(0, 200);
    } catch {
      return '[unserializable object]';
    }
  }
  return String(value).slice(0, 200);
}

async function runNever<S, T>(
  s: Run<S>,
  read: Read<S, [], T>,
  opts: {
    readonly forMs: number;
    readonly stepMs?: number;
    readonly pred?: (t: T) => boolean;
  }
): Promise<void> {
  const stepMs = opts.stepMs ?? DEFAULT_POLL_MS;
  const pred = opts.pred ?? ((t: unknown) => Boolean(t));
  const pollLimit = boundedPollCount(opts.forMs, stepMs) + 1;
  let waited = 0;
  for (let poll = 0; poll < pollLimit && waited < opts.forMs; poll++) {
    const value = await s.read(read);
    if (pred(value)) {
      throw new Error(`never: predicate became true at ${String(waited)}ms`);
    }
    await s.advanceTime(stepMs);
    waited += stepMs;
  }
}

async function applyAction<S>(
  internal: RunInternal<S>,
  action: CatalogAction<S>,
  applyArgs: readonly unknown[]
): Promise<void> {
  const resolved = resolveApplyArgs(action, applyArgs);
  pushMemoFrame();
  let enabled: boolean;
  try {
    enabled = await action.enabled(internal.surface);
  } finally {
    popMemoFrame();
  }
  if (!enabled) throw new ActionNotEnabled(action.name);

  await runCheckpoint(internal, action.name, resolved, (surf, ...a) =>
    action.act(surf, ...a)
  );
}

export function applyRecordedAction<S>(
  internal: RunInternal<S>,
  action: CatalogAction<S>,
  args: readonly unknown[]
): Promise<void> {
  return applyAction(internal, action, args);
}

async function disposeRun<S>(
  monitors: MonitorState<S>[],
  surface: S,
  session: Session
): Promise<void> {
  const endViolations = await disposeMonitors(monitors, surface);
  await session.dispose();
  if (endViolations.length > 0)
    throw present(endViolations[0], 'endViolations[0]');
}

type RunParts<S> = {
  readonly surface: S;
  readonly session: Session;
  readonly system: System<S, unknown>;
  readonly systemArgs: unknown;
  readonly runtimeName: string;
  readonly monitors: MonitorState<S>[];
  readonly actionRng: Rng;
};

function createRunInternal<S>(parts: RunParts<S>): RunInternal<S> {
  return {
    surface: parts.surface,
    session: parts.session,
    system: parts.system,
    systemName: parts.system.name,
    args: parts.systemArgs,
    runtimeName: parts.runtimeName,
    monitors: parts.monitors,
    transitions: [],
    steps: [],
    rng: parts.actionRng,
    step: 0,
  };
}

export type RunHandle<S> = {
  readonly run: Run<S>;
  readonly internal: RunInternal<S>;
};

function buildRun<S>(parts: RunParts<S>): RunHandle<S> {
  const internal = createRunInternal(parts);
  const s: Run<S> = {
    apply: (action, ...applyArgs) => applyAction(internal, action, applyArgs),
    async read(readFn, ...readArgs) {
      pushMemoFrame();
      try {
        return await observeRead(readFn, internal.surface, readArgs);
      } finally {
        popMemoFrame();
      }
    },
    async assert(p) {
      await assertProperty(p, internal.surface, internal.step);
    },
    async advanceTime(ms) {
      await runCheckpoint(internal, ELAPSE_ACTION, [ms], async () => {
        await internal.session.advanceTime(ms);
      });
    },
    until: (readFn, opts) =>
      runUntil(
        s,
        readFn,
        () => internal.session.scheduler.starvedAdvances(),
        opts
      ),
    never: (readFn, opts) => runNever(s, readFn, opts),
    async randomActions(opts) {
      const { randomActions } = await import('./random-actions');
      return randomActions(internal, opts ?? {});
    },
    [Symbol.asyncDispose]: () =>
      disposeRun(internal.monitors, internal.surface, internal.session),
  };
  return { run: s, internal };
}

export async function openRun<S>(
  system: System<S, unknown>,
  request: OpenRunRequest
): Promise<RunHandle<S>> {
  const resolved = await resolveRuntime(system, request.runtime);
  const session = await resolved.runtime.open(request.seed);
  const systemArgs = mergeArgs(system.args, request.args);
  const surface: S = await system.create(session, systemArgs);

  const registry = getSystemRegistry(system);
  pushMemoFrame();
  let monitors: MonitorState<S>[];
  try {
    monitors = await bootMonitors(registry.properties, surface);
    const v0 = await resumeMonitors(monitors, surface, 0);
    if (v0.length > 0) throw present(v0[0], 'v0[0]');
  } finally {
    popMemoFrame();
  }

  return buildRun({
    surface,
    session,
    system,
    systemArgs,
    runtimeName: resolved.name,
    monitors,
    actionRng: session.ports.rng.fork('actions'),
  });
}

export async function run<S, Args = void>(
  system: System<S, Args>,
  opts: RunOptions<S, Args>
): Promise<Run<S>> {
  const handle = await openRun(system, {
    seed: opts.seed,
    runtime: opts.runtime,
    args: 'args' in opts ? opts.args : undefined,
  });
  return handle.run;
}
