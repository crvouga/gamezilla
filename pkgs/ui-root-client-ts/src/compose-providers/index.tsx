import type { JSX } from '@solidjs/web';
import { type Component, type ParentProps, untrack } from 'solid-js';

export type ProviderComponent = Component<ParentProps>;

export type ComposeProvidersProps = ParentProps<{
  /** Context providers to nest, listed outermost-first. */
  providers: readonly ProviderComponent[];
}>;

/**
 * `ComposeProviders` -- nests context providers without deep JSX indentation.
 *
 * Pass `providers` outermost-first; each entry must accept `{ children }`.
 * The last provider wraps the supplied `children` directly.
 *
 * @example
 * ```tsx
 * <ComposeProviders providers={[ThemeProvider, AuthProvider]}>
 *   <App />
 * </ComposeProviders>
 * ```
 */
export function ComposeProviders(props: ComposeProvidersProps): JSX.Element {
  const providers = untrack(() => props.providers);
  const children = {
    get nested() {
      return props.children;
    },
  };
  const renderOutermost = providers.reduceRight<() => JSX.Element>(
    (renderInner, Provider) => () => <Provider>{renderInner()}</Provider>,
    () => children.nested
  );
  return renderOutermost();
}
