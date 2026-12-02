import type { Awaitable } from './awaitable';
import type { RuntimeDef } from './define-runtime';
import { isRuntimeDef } from './define-runtime';
import type { CatalogAction, CatalogProperty, SYSTEM_TAG } from './effect';
import type { Gen } from './gen';
import type { Ports, Runtime, Session } from './runtime-types';

export type SystemCreate<S, Args = void> = {
  bivarianceHack(session: Session, args: Args): Awaitable<S>;
}['bivarianceHack'];

export type SystemRuntimeEntry = {
  readonly name: string;
  readonly isDefault: boolean;
  readonly create: () => Awaitable<Runtime<Ports>>;
};

export type SystemRegistry<S> = {
  readonly actions: CatalogAction<S>[];
  readonly properties: CatalogProperty<S>[];
  readonly runtimeEntries: readonly SystemRuntimeEntry[];
  readonly defaultRuntimeName: string;
};

export type SystemCore<S, Args = void> = {
  readonly [SYSTEM_TAG]: true;
  readonly name: string;
  readonly create: SystemCreate<S, Args>;
  readonly args: Args | undefined;
  readonly sample: (() => Gen<Args>) | undefined;
};

const registries = new WeakMap<object, unknown>();

// Checks the registry's top-level shape at runtime. The element type S is the
// caller's contract, set when the system was defined with its registry.
function isSystemRegistry<S>(value: unknown): value is SystemRegistry<S> {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'actions' in value &&
    Array.isArray(value.actions) &&
    'properties' in value &&
    Array.isArray(value.properties) &&
    'runtimeEntries' in value &&
    Array.isArray(value.runtimeEntries) &&
    'defaultRuntimeName' in value &&
    typeof value.defaultRuntimeName === 'string'
  );
}

export function attachSystemRegistry<S, Args>(
  system: SystemCore<S, Args>,
  registry: SystemRegistry<S>
): void {
  registries.set(system, registry);
}

export function getSystemRegistry<S, Args>(
  system: SystemCore<S, Args>
): SystemRegistry<S> {
  const reg: unknown = registries.get(system);
  if (!isSystemRegistry<S>(reg)) {
    throw new Error('getSystemRegistry: system is not registered');
  }
  return reg;
}

export function poolActions<S>(
  system: SystemCore<S, unknown>
): CatalogAction<S>[] {
  return getSystemRegistry(system).actions.filter((a) => a.pool !== false);
}

export type ActionSlice<S> = readonly (string | CatalogAction<S>)[];

export function resolveActions<S>(
  system: SystemCore<S, unknown>,
  slice: ActionSlice<S> | undefined
): CatalogAction<S>[] {
  if (slice === undefined) return poolActions(system);
  const registered = getSystemRegistry(system).actions;
  return slice.map((entry) => {
    if (typeof entry !== 'string') return entry;
    const found = registered.find((a) => a.name === entry);
    if (found === undefined) {
      throw new Error(
        `system '${system.name}': unknown action '${entry}' (have: ${registered.map((a) => a.name).join(', ')})`
      );
    }
    return found;
  });
}

export type RuntimeOption = string | RuntimeDef;

export type ResolvedRuntime = {
  readonly name: string;
  readonly runtime: Runtime<Ports>;
};

export async function resolveRuntime(
  system: SystemCore<unknown, unknown>,
  runtime: RuntimeOption | undefined
): Promise<ResolvedRuntime> {
  if (isRuntimeDef(runtime)) {
    return { name: runtime.name, runtime: await runtime.create() };
  }
  const reg = getSystemRegistry(system);
  const name = runtime ?? reg.defaultRuntimeName;
  const entry = reg.runtimeEntries.find((h) => h.name === name);
  if (entry === undefined) {
    throw new Error(
      `system '${system.name}': unknown runtime '${name}' (have: ${reg.runtimeEntries.map((h) => h.name).join(', ')})`
    );
  }
  return { name: entry.name, runtime: await entry.create() };
}
