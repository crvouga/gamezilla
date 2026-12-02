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
  create(ctx: TraceContext): Promise<W>;
  dispose(world: W): Promise<void>;
  settle?(
    world: W,
    matches: () => Promise<boolean>,
    opts: { readonly stepMs?: number }
  ): Promise<void>;
  record?<T>(world: W, meta: TraceStepMeta, fn: () => Promise<T>): Promise<T>;
  calls?(world: W): readonly string[];
  isHostLimit?(cause: unknown): boolean;
};

export type Picks = Readonly<Record<string, QuintValue>>;

/**
 * One binding action. Declared with method syntax so a binding over a world
 * type W can be stored among the process-wide bindings as QuintBinding<unknown>
 * without a cast: the registry only ever hands a world back to the binding
 * that made it.
 */
type WorldAction<W> = { run(world: W, picks: Picks): Promise<void> }['run'];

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
  readonly actions: Readonly<Record<string, WorldAction<W>>>;
  observe(world: W): Promise<Readonly<Record<string, QuintValue>>>;
  fingerprint?(world: W): Promise<string>;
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

function isRegistry(value: unknown): value is Registry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'world' in value &&
    'variants' in value &&
    'bindings' in value &&
    value.bindings instanceof Map
  );
}

function registry(): Registry {
  const existing: unknown = Reflect.get(globalThis, REGISTRY_KEY);
  if (isRegistry(existing)) return existing;
  const created: Registry = {
    world: null,
    variants: null,
    bindings: new Map(),
  };
  Reflect.set(globalThis, REGISTRY_KEY, created);
  return created;
}

export function setQuintWorld<W>(world: QuintWorld<W>): void {
  registry().world = world;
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
  bindings.set(binding.model, binding);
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
