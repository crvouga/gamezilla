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

function registry(): Registry {
  const host = globalThis as { [REGISTRY_KEY]?: Registry };
  host[REGISTRY_KEY] ??= { bindings: new Map() };
  return host[REGISTRY_KEY];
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
