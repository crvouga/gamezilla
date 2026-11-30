import { registerDeferred } from '@pkgs/async-root-shared-ts/deferred';
import { type Component, lazy } from 'solid-js';

export function deferredComponent<T extends Component<never>>(
  load: () => Promise<{ readonly default: T }>
): T;
export function deferredComponent<
  M extends Record<string, unknown>,
  K extends keyof M & string,
>(load: () => Promise<M>, exportName: K): M[K];
export function deferredComponent(
  load: () => Promise<Record<string, unknown>>,
  exportName?: string
): unknown {
  const component = lazy(load, { export: exportName ?? 'default' });
  registerDeferred(() => component.preload());
  return component;
}
