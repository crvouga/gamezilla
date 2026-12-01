// @io-wall-ok dynamic
import type { QuintValue } from './itf';

export type TraceContext = {
  readonly packageName: string;
  readonly specUri: string;
  readonly model: string;
  readonly trace: number;
  readonly seed: string;
  readonly testId: string;
  readonly title: string;
  readonly variant?: TraceVariant;
};

export type ModelParameters = Readonly<Record<string, boolean>>;

export type TraceVariant = {
  readonly id: string;
  readonly label: string;
  readonly parameters?: ModelParameters;
};

export type VariedModel = {
  readonly model: string;
  readonly specUri: string;
  readonly parameters?: readonly string[];
};

export type TraceVariants = (
  model: VariedModel
) => readonly TraceVariant[] | null;

export type TraceStepMeta = {
  readonly title: string;
  readonly detail: string;
};

export type QuintWorld<W> = {
  readonly create: (ctx: TraceContext) => Promise<W>;
  readonly dispose: (world: W) => Promise<void>;
  readonly settle?: (
    world: W,
    matches: () => Promise<boolean>,
    opts: { readonly stepMs?: number }
  ) => Promise<void>;
  readonly record?: <T>(
    world: W,
    meta: TraceStepMeta,
    fn: () => Promise<T>
  ) => Promise<T>;
  readonly calls?: (world: W) => readonly string[];
  readonly isHostLimit?: (cause: unknown) => boolean;
};

export type Picks = Readonly<Record<string, QuintValue>>;

export type QuintBinding<W> = {
  readonly model: string;
  readonly traces?: number;
  readonly maxSteps?: number;
  readonly verifySteps?: number;
  readonly inductiveInvariant?: string;
  readonly separateInduction?: boolean;
  readonly inductionCaseGroupSize?: number;
  readonly boundedInvariantGroupSize?: number;
  readonly inferPolymorphicTypes?: boolean;
  readonly verifyTimeoutMs?: number;
  readonly encoding?: 'fun-arrays';
  readonly invariantMode?: 'before' | 'after';
  readonly shortCircuit?: boolean;
  readonly settleStepMs?: number;
  readonly timeoutMs?: number;
  readonly regressions?: readonly {
    readonly id: string;
    readonly title: string;
    readonly seed: string;
    readonly parameters?: ModelParameters;
    readonly itf: unknown;
  }[];
  readonly actions: Readonly<
    Record<string, (world: W, picks: Picks) => Promise<void>>
  >;
  readonly observe: (world: W) => Promise<Readonly<Record<string, QuintValue>>>;
  readonly fingerprint?: (world: W) => Promise<string>;
};

export const DEFAULT_TRACES = 4;
export const DEFAULT_MAX_STEPS = 10;
export const DEFAULT_VERIFY_STEPS = 4;
export const DEFAULT_VERIFY_TIMEOUT_MS = 240_000;

type Registry = {
  world: QuintWorld<unknown> | null;
  variants: TraceVariants | null;
  readonly bindings: Map<string, QuintBinding<unknown>>;
};

const REGISTRY_KEY = Symbol.for('quint.registry');

function registry(): Registry {
  const host = globalThis as { [REGISTRY_KEY]?: Registry };
  host[REGISTRY_KEY] ??= { world: null, variants: null, bindings: new Map() };
  return host[REGISTRY_KEY];
}

export function setQuintWorld<W>(world: QuintWorld<W>): void {
  registry().world = world as QuintWorld<unknown>;
}

export function quintWorld(): QuintWorld<unknown> {
  const world = registry().world;
  if (world === null) {
    throw new Error(
      'quint: no world registered — the package quint entry (tests/quint/index.ts) must call setQuintWorld (for harnesses: useQuintHarness)'
    );
  }
  return world;
}

export function defineTraceVariants(variants: TraceVariants): void {
  const reg = registry();
  if (reg.variants !== null)
    throw new Error('quint: trace variants are already defined');
  reg.variants = variants;
}

export function traceVariants(
  model: VariedModel
): readonly TraceVariant[] | null {
  return registry().variants?.(model) ?? null;
}

export function bindQuintModel<W>(binding: QuintBinding<W>): void {
  const bindings = registry().bindings;
  if (bindings.has(binding.model)) {
    throw new Error(`quint: model ${binding.model} is bound twice`);
  }
  bindings.set(binding.model, binding as QuintBinding<unknown>);
}

export function findQuintBinding(
  model: string
): QuintBinding<unknown> | undefined {
  return registry().bindings.get(model);
}

export function quintBinding(model: string): QuintBinding<unknown> {
  const binding = findQuintBinding(model);
  if (binding === undefined) {
    throw new Error(
      `quint: model ${model} has no binding — add bindQuintModel({ model: '${model}', … }) under tests/quint/ and import it from tests/quint/index.ts`
    );
  }
  return binding;
}
