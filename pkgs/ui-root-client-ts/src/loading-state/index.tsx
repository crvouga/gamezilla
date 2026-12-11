import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { onSettled, Show } from 'solid-js';
import { assertNothingBelow } from '../settled-place';
import type { SpinnerProps } from '../spinner/index';
import { Spinner } from '../spinner/index';
import { quietActivityAtMount } from '../spinner-context/index';
import type { StateBlockVariant } from '../state-block/index';
import { StateBlock } from '../state-block/index';

export type LoadingStateProps = {
  /** Optional caption rendered under the spinner. */
  caption?: JSX.Element | undefined;
  /** Layout density. Defaults to `'fill'`. */
  variant?: StateBlockVariant | undefined;
  /**
   * Spinner size. Defaults to {@link loadingStateSpinnerSize} of the
   * variant: `lg` for a whole-screen `fill`, `md`
   * for an inline `compact` block.
   */
  size?: SpinnerProps['size'];
  /**
   * This wait is known to push the content below it when it settles. Listed in
   * layout-stability.ts; the list only shrinks.
   */
  knownJump?: true | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

export function loadingStateSpinnerSize(
  variant: StateBlockVariant | undefined
): NonNullable<SpinnerProps['size']> {
  return (variant ?? 'fill') === 'fill' ? 'lg' : 'md';
}

/**
 * `LoadingState` -- canonical async loading block.
 *
 * The one block a screen, section or sheet shows while it waits: the
 * `Spinner` with an optional caption underneath. Two variants:
 *   - `'fill'`    (default) -- centered 40px Spinner inside `flex: 1`. Use for
 *                              full-screen Suspense fallbacks and screen-level
 *                              loads.
 *   - `'compact'` -- 24px Spinner, intrinsic height, padded. Use inline
 *                    inside a `Card` or section.
 *
 * @example
 * ```tsx
 * <Loading fallback={<LoadingState />}>{children}</Loading>
 * <LoadingState caption={t`Loading entity…`} />
 * <LoadingState variant="compact" caption={t`Waiting for metrics…`} />
 * ```
 */
export function LoadingState(props: LoadingStateProps): JSX.Element {
  const { t } = useLingui();
  const quiet = quietActivityAtMount();
  const caption = () => props.caption ?? (quiet ? t`Loading…` : undefined);
  let content: HTMLDivElement | undefined;
  onSettled(() => {
    const wait = content?.parentElement?.parentElement;
    if (wait && props.knownJump !== true) assertNothingBelow(wait);
  });
  return (
    <StateBlock
      variant={props.variant}
      dataSet={{ component: 'LoadingState', ...props.dataSet }}
    >
      <div
        ref={(element) => {
          content = element;
        }}
        class="box items-center gap-2 loadingReveal"
      >
        <Show when={!quiet}>
          <Spinner
            size={props.size ?? loadingStateSpinnerSize(props.variant)}
          />
        </Show>
        <Show when={caption() != null}>
          <p
            role={quiet ? 'status' : undefined}
            class="text textCaption text-center"
          >
            {caption()}
          </p>
        </Show>
      </div>
    </StateBlock>
  );
}
