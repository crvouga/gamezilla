// @io-wall-ok dynamic
import type { BurnTier } from './alert-policy';
import type { Measurement } from './evaluate';
import type { AlertPolicy, Slo } from './model';

export type MeasureContext = {
  readonly nowMs: number;
  readonly startMs: number;
  readonly endMs: number;
};

export type Measure = (context: MeasureContext) => Promise<Measurement>;

export type ObjectivesLayer = 'implementation' | 'release';

export type AlertResponse = {
  readonly owner: string;
  readonly runbook: string;
  readonly command: string;
};

export type AlertingBinding = {
  readonly minimumEventsPerHour: (slo: Slo) => number;
  readonly tiers?: (slo: Slo) => readonly BurnTier[];
  readonly respond: (input: {
    readonly slo: Slo;
    readonly policy?: AlertPolicy;
    readonly lookbackWindow: string;
  }) => AlertResponse;
};

export type ObjectivesBinding = {
  readonly spec: string;
  readonly layer?: ObjectivesLayer;
  readonly measure: Readonly<Record<string, Measure>>;
  readonly nowMs?: () => number;
  readonly alerting?: AlertingBinding;
  readonly timeoutMs?: number;
  readonly whenNoEvidence?: 'fail' | 'quiet';
};

type Registry = { readonly bindings: Map<string, ObjectivesBinding> };

const REGISTRY_KEY = Symbol.for('openslo.registry');

function isRegistry(value: unknown): value is Registry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'bindings' in value &&
    value.bindings instanceof Map
  );
}

function registry(): Registry {
  const existing: unknown = Reflect.get(globalThis, REGISTRY_KEY);
  if (isRegistry(existing)) return existing;
  const created: Registry = { bindings: new Map() };
  Reflect.set(globalThis, REGISTRY_KEY, created);
  return created;
}

export function bindObjectives(binding: ObjectivesBinding): void {
  const bindings = registry().bindings;
  if (bindings.has(binding.spec)) {
    throw new Error(`openslo: objectives ${binding.spec} are bound twice`);
  }
  bindings.set(binding.spec, binding);
}

export function objectivesBinding(spec: string): ObjectivesBinding {
  const binding = registry().bindings.get(spec);
  if (binding === undefined) {
    throw new Error(
      `openslo: objectives ${spec} have no binding — add tests/openslo/${spec}.binding.ts with bindObjectives({ spec: '${spec}', measure: { … } }) and import it from tests/openslo/index.ts`
    );
  }
  return binding;
}

export function objectiveSpecStem(specPath: string): string {
  const file = specPath.split(/[\\/]/).at(-1) ?? specPath;
  return file.replace(/\.openslo\.ya?ml$/, '');
}
