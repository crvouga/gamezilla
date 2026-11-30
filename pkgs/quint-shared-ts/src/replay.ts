import type { ItfState, ItfTrace, QuintValue } from './itf';
import { quintEqual, renderQuint } from './itf';
import type { Picks, QuintBinding, QuintWorld, TraceContext } from './registry';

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

export async function replayTrace(args: ReplayArgs): Promise<string | null> {
  const { ctx, trace, world, binding } = args;
  const abandoned = () => args.abandoned?.aborted === true;
  const w = await world.create(ctx);
  let failure: Error | undefined;
  let at = 0;
  let callsBefore = 0;
  let observedNames: readonly string[] | null = null;
  try {
    for (const [index, state] of trace.states.entries()) {
      if (abandoned()) return null;
      at = index;
      callsBefore = world.calls?.(w).length ?? 0;
      const act = binding.actions[state.action];
      const run = async () => {
        if (act === undefined) {
          throw new Error(
            `${binding.model} has no binding for Quint action "${state.action}" (bound: ${Object.keys(binding.actions).join(', ')})`
          );
        }
        await act(w, state.picks as Picks);
        observedNames = await checkState(args, w, index, state);
      };
      const meta = {
        title: describeStep(state),
        detail: observedPart(state, observedNames),
      };
      try {
        await (world.record === undefined ? run() : world.record(w, meta, run));
      } catch (cause) {
        if (world.isHostLimit?.(cause) !== true) throw cause;
        const rest = trace.states.length - index - 1;
        console.warn(
          `${ctx.specUri} ${ctx.title}: ${(cause as Error).message} at ${describeStep(state)} — ${String(rest)} later step(s) not replayed`
        );
        return null;
      }
    }
    return binding.fingerprint === undefined
      ? null
      : await binding.fingerprint(w);
  } catch (cause) {
    if (abandoned()) return null;
    failure = new Error(
      formatTraceFailure({
        ctx,
        trace,
        failedAt: at,
        calls: (world.calls?.(w) ?? []).slice(callsBefore),
        cause,
      }),
      { cause }
    );
    throw failure;
  } finally {
    await world.dispose(w).catch((error: unknown) => {
      if (abandoned()) return;
      if (failure === undefined) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new AggregateError(
        [failure, error],
        `${failure.message}\nTrace cleanup also failed: ${detail}`,
        { cause: failure }
      );
    });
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
