import type { ItfState, ItfTrace, QuintValue } from './itf';
import { quintEqual, renderQuint } from './itf';
import type { QuintBinding, QuintWorld, TraceContext } from './registry';

export function describeStep(state: ItfState): string {
  const picks = Object.entries(state.picks)
    .map(([name, value]) => `${name}: ${renderQuint(value)}`)
    .join(', ');
  return `${state.action}(${picks})`;
}

type Mismatch = {
  readonly name: string;
  readonly expected: QuintValue;
  readonly observed: QuintValue;
};

function mismatches(
  expected: Readonly<Record<string, QuintValue>>,
  observed: Readonly<Record<string, QuintValue>>
): readonly Mismatch[] {
  const missing = Object.keys(expected).filter(
    (name) => !name.startsWith('_') && !Object.hasOwn(observed, name)
  );
  if (missing.length > 0) {
    throw new Error(
      `observe did not read public variables: ${missing.join(', ')}`
    );
  }
  const out: Mismatch[] = [];
  for (const [name, value] of Object.entries(observed)) {
    const want = expected[name];
    if (want === undefined) {
      throw new Error(
        `observe returned "${name}", which is not a variable of the model (${Object.keys(expected).join(', ')})`
      );
    }
    if (!quintEqual(want, value)) {
      out.push({ name, expected: want, observed: value });
    }
  }
  return out;
}

function observedPart(
  state: ItfState,
  names: readonly string[] | null
): string {
  return Object.entries(state.vars)
    .filter(([name]) => names === null || names.includes(name))
    .map(([name, value]) => `${name} = ${renderQuint(value)}`)
    .join('\n');
}

export class TraceDivergence extends Error {
  constructor(
    readonly step: number,
    readonly differences: readonly Mismatch[]
  ) {
    super(
      [
        'the product is not in the state the model reached:',
        ...differences.map(
          (d) =>
            `  ${d.name}\n    model:   ${renderQuint(d.expected)}\n    product: ${renderQuint(d.observed)}`
        ),
      ].join('\n')
    );
    this.name = 'TraceDivergence';
  }
}

export type TraceFailure = {
  readonly ctx: TraceContext;
  readonly trace: ItfTrace;
  readonly failedAt: number;
  readonly calls: readonly string[];
  readonly cause: unknown;
};

function causeText(cause: unknown): string {
  if (cause instanceof Error) {
    const stackHead = (cause.stack ?? '')
      .split('\n')
      .filter((line) => line.trim().startsWith('at '))
      .slice(0, cause instanceof TraceDivergence ? 0 : 4);
    return [...cause.message.split('\n'), ...stackHead].join('\n    ');
  }
  return String(cause);
}

export function formatTraceFailure(f: TraceFailure): string {
  const steps = f.trace.states
    .map((state, i) => {
      const mark = i < f.failedAt ? '✓' : i === f.failedAt ? '✗' : '-';
      return `    ${mark} ${String(i).padStart(2)} ${describeStep(state)}`;
    })
    .join('\n');
  const calls =
    f.calls.length === 0
      ? '    (no world calls recorded)'
      : f.calls.map((call) => `    ${call}`).join('\n');
  const failing = f.trace.states[f.failedAt];
  return [
    `trace failed: ${f.ctx.title}`,
    `  package: ${f.ctx.packageName}`,
    `  model:   ${f.ctx.specUri}  (seed ${f.ctx.seed})`,
    `  step:    ${String(f.failedAt)} ${failing === undefined ? '?' : describeStep(failing)}`,
    '  world calls during the step:',
    calls,
    `  cause: ${causeText(f.cause)}`,
    '  trace:',
    steps,
    `  replay: bun run spec ${f.ctx.specUri}  (traces: <package>/.cache/harness-report/<part>/quint/${f.ctx.model}/)`,
  ].join('\n');
}

export type ReplayArgs = {
  readonly ctx: TraceContext;
  readonly trace: ItfTrace;
  readonly world: QuintWorld<unknown>;
  readonly binding: QuintBinding<unknown>;
  readonly abandoned?: AbortSignal;
};

async function checkState(
  { world, binding }: Pick<ReplayArgs, 'world' | 'binding'>,
  w: unknown,
  step: number,
  state: ItfState
): Promise<readonly string[]> {
  let observed = await binding.observe(w);
  if (
    world.settle !== undefined &&
    mismatches(state.vars, observed).length > 0
  ) {
    await world.settle(
      w,
      async () => {
        observed = await binding.observe(w);
        return mismatches(state.vars, observed).length === 0;
      },
      binding.settleStepMs === undefined ? {} : { stepMs: binding.settleStepMs }
    );
  }
  const names = Object.keys(observed);
  if (names.length === 0) {
    throw new Error(`${binding.model}: observe returned no model variable`);
  }
  const differences = mismatches(state.vars, observed);
  if (differences.length > 0) throw new TraceDivergence(step, differences);
  return names;
}

function isAbandoned(args: ReplayArgs): boolean {
  return args.abandoned?.aborted === true;
}

type Progress = {
  at: number;
  callsBefore: number;
  observedNames: readonly string[] | null;
};

async function runState(
  args: ReplayArgs,
  w: unknown,
  index: number,
  state: ItfState
): Promise<readonly string[]> {
  const { binding } = args;
  const act = binding.actions[state.action];
  if (act === undefined) {
    throw new Error(
      `${binding.model} has no binding for Quint action "${state.action}" (bound: ${Object.keys(binding.actions).join(', ')})`
    );
  }
  await act(w, state.picks);
  return checkState(args, w, index, state);
}

function causeMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function warnHostLimit(
  args: ReplayArgs,
  state: ItfState,
  index: number,
  cause: unknown
): void {
  const rest = args.trace.states.length - index - 1;
  console.warn(
    `${args.ctx.specUri} ${args.ctx.title}: ${causeMessage(cause)} at ${describeStep(state)} — ${String(rest)} later step(s) not replayed`
  );
}

type Step = { readonly index: number; readonly state: ItfState };

/** Replays one step. Resolves true when the world hit a host limit and the trace stops there. */
async function replayStep(
  args: ReplayArgs,
  w: unknown,
  step: Step,
  progress: Progress
): Promise<boolean> {
  const { world } = args;
  const { index, state } = step;
  const run = async () => {
    progress.observedNames = await runState(args, w, index, state);
  };
  const meta = {
    title: describeStep(state),
    detail: observedPart(state, progress.observedNames),
  };
  try {
    await (world.record === undefined ? run() : world.record(w, meta, run));
    return false;
  } catch (cause) {
    if (world.isHostLimit?.(cause) !== true) throw cause;
    warnHostLimit(args, state, index, cause);
    return true;
  }
}

async function replaySteps(
  args: ReplayArgs,
  w: unknown,
  progress: Progress
): Promise<string | null> {
  const { binding, world, trace } = args;
  for (const [index, state] of trace.states.entries()) {
    if (isAbandoned(args)) return null;
    progress.at = index;
    progress.callsBefore = world.calls?.(w).length ?? 0;
    if (await replayStep(args, w, { index, state }, progress)) return null;
  }
  return binding.fingerprint === undefined
    ? null
    : await binding.fingerprint(w);
}

function traceFailure(
  args: ReplayArgs,
  w: unknown,
  progress: Progress,
  cause: unknown
): Error {
  const { ctx, trace, world } = args;
  const text = formatTraceFailure({
    ctx,
    trace,
    failedAt: progress.at,
    calls: (world.calls?.(w) ?? []).slice(progress.callsBefore),
    cause,
  });
  return new Error(text, { cause });
}

function cleanupFailure(failure: Error, error: unknown): AggregateError {
  const detail = error instanceof Error ? error.message : String(error);
  return new AggregateError(
    [failure, error],
    `${failure.message}\nTrace cleanup also failed: ${detail}`,
    { cause: failure }
  );
}

async function disposeTrace(
  args: ReplayArgs,
  w: unknown,
  failure: Error | undefined
): Promise<void> {
  await args.world.dispose(w).catch((error: unknown) => {
    if (isAbandoned(args)) return;
    if (failure === undefined) throw error;
    throw cleanupFailure(failure, error);
  });
}

export async function replayTrace(args: ReplayArgs): Promise<string | null> {
  const w = await args.world.create(args.ctx);
  const progress: Progress = { at: 0, callsBefore: 0, observedNames: null };
  let failure: Error | undefined;
  try {
    return await replaySteps(args, w, progress);
  } catch (cause) {
    if (isAbandoned(args)) return null;
    failure = traceFailure(args, w, progress, cause);
    throw failure;
  } finally {
    await disposeTrace(args, w, failure);
  }
}

export async function replayTraceTwice(args: ReplayArgs): Promise<void> {
  const once = await replayTrace(args);
  const twice = await replayTrace(args);
  if (once !== twice) {
    throw new Error(
      `${args.binding.model}: trace ${String(args.ctx.trace)} replayed twice ended in different states — the run depends on more than its seed and trace\n  once:  ${String(once)}\n  twice: ${String(twice)}`
    );
  }
}

export function untakenActions(
  binding: QuintBinding<unknown>,
  traces: readonly ItfTrace[]
): readonly string[] {
  const taken = new Set(
    traces.flatMap((trace) => trace.states.map((state) => state.action))
  );
  return Object.keys(binding.actions).filter((name) => !taken.has(name));
}
