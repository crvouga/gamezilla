import { registerDeferred } from '@pkgs/async-root-shared-ts/deferred';
import { type Component, lazy } from 'solid-js';

/**
 * A component whose code is kept out of the first load: it renders through
 * the nearest `Loading` boundary until its module arrives, and
 * `prefetchDeferred` loads it ahead of need. A failed load reaches the
 * nearest error boundary; rendering it again retries the load.
 */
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
  const component =
    exportName === undefined
      ? lazy(load as () => Promise<{ default: Component<never> }>)
      : lazy(load, { export: exportName });
  registerDeferred(() => component.preload());
  return component;
}
