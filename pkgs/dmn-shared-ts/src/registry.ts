// @io-wall-ok dynamic
import type { DecisionInput, DecisionOutput } from './evaluate';

export type DecisionContext<World> = {
  readonly decisionId: string;
  readonly caseId: string;
  readonly world: World;
};

export type DecisionLayer<World = undefined> = {
  readonly observes?: readonly string[];
  readonly applies?: (input: DecisionInput) => boolean;
  readonly decide: (
    input: DecisionInput,
    context: DecisionContext<World>
  ) => Promise<DecisionOutput> | DecisionOutput;
};

export type DecisionBinding<World = undefined> = {
  readonly spec: string;
  readonly decisions?: readonly string[];
  readonly layers: Readonly<Record<string, DecisionLayer<World>>>;
  readonly open?: () => Promise<World> | World;
  readonly close?: (world: World) => Promise<void> | void;
  readonly timeoutMs?: number;
};

type Registry = { readonly bindings: Map<string, DecisionBinding<unknown>> };

const REGISTRY_KEY = Symbol.for('dmn.registry');

function registry(): Registry {
  const host = globalThis as { [REGISTRY_KEY]?: Registry };
  host[REGISTRY_KEY] ??= { bindings: new Map() };
  return host[REGISTRY_KEY];
}

export function bindDecisions<World = undefined>(
  binding: DecisionBinding<World>
): void {
  const bindings = registry().bindings;
  if (bindings.has(binding.spec)) {
    throw new Error(`dmn: spec ${binding.spec} is bound twice`);
  }
  bindings.set(binding.spec, binding as DecisionBinding<unknown>);
}

export function decisionBinding(spec: string): DecisionBinding<unknown> {
  const binding = registry().bindings.get(spec);
  if (binding === undefined) {
    throw new Error(
      `dmn: spec ${spec}.dmn has no binding — add tests/decisions/${spec}.binding.ts calling bindDecisions({ spec: '${spec}', layers: { … } }) and import it from tests/decisions/index.ts`
    );
  }
  return binding;
}
