// @io-wall-ok dynamic
import type { Snapshot } from './world';

export type StructureBinding = {
  readonly spec: string;
  readonly snapshots: Readonly<
    Record<string, () => Promise<readonly Snapshot[]>>
  >;
};

type Registry = { readonly bindings: Map<string, StructureBinding> };

const REGISTRY_KEY = Symbol.for('alloy.registry');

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

export function bindStructure(binding: StructureBinding): void {
  const bindings = registry().bindings;
  if (bindings.has(binding.spec)) {
    throw new Error(`alloy: structure spec ${binding.spec} is bound twice`);
  }
  bindings.set(binding.spec, binding);
}

export function structureBinding(spec: string): StructureBinding {
  const binding = registry().bindings.get(spec);
  if (binding === undefined) {
    throw new Error(
      `alloy: structure spec ${spec} has no binding — add bindStructure({ spec: '${spec}', snapshots: { … } }) in tests/structure/${spec}.binding.ts and import it from tests/structure/index.ts`
    );
  }
  return binding;
}
