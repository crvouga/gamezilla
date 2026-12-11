// @io-wall-ok build
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { onSettled, Show } from 'solid-js';
import type { SpinnerProps } from '../spinner/index';
import { Spinner } from '../spinner/index';
import { quietActivityAtMount } from '../spinner-context/index';
import type { StateBlockVariant } from '../state-block/index';
import { StateBlock } from '../state-block/index';

const MAX_DEPTH = 128;
const SIDE_BY_SIDE = new Set(['flex-row', 'grid', 'inline-flex']);
const OUT_OF_FLOW = new Set(['absolute', 'fixed', 'hidden', 'sr-only']);
const HELD_SIZE = new Set(['flex-1', 'grow', 'absolute', 'fixed']);
const IN_ORDER = '[data-waits-in-order]';
const BOUNDARY = '[role="dialog"], [role="row"]';
const REPLACED_WHOLE = '[data-settles="together"], body';

function hasClass(element: Element, names: ReadonlySet<string>): boolean {
  return [...element.classList].some((name) => names.has(name));
}

function takesPlace(element: Element): boolean {
  return (
    !element.hasAttribute('hidden') &&
    !hasClass(element, OUT_OF_FLOW) &&
    (element.textContent.trim() !== '' ||
      element.querySelector('img, input, button, svg') !== null)
  );
}

function firstFollower(element: Element): Element | null {
  const parent = element.parentElement;
  if (parent === null || hasClass(parent, SIDE_BY_SIDE)) return null;
  if (parent.matches(IN_ORDER)) return null;
  const siblings = [...parent.children];
  return siblings.slice(siblings.indexOf(element) + 1).find(takesPlace) ?? null;
}

function holdsItsSize(element: Element): boolean {
  return element.matches(BOUNDARY) || hasClass(element, HELD_SIZE);
}

export function contentBelow(wait: Element): Element | null {
  let current: Element | null = wait;
  for (let depth = 0; depth < MAX_DEPTH && current !== null; depth++) {
    if (current !== wait && holdsItsSize(current)) return null;
    if (current.parentElement?.matches(REPLACED_WHOLE)) return null;
    const follower = firstFollower(current);
    if (follower !== null) return follower;
    current = current.parentElement;
  }
  return null;
}

function nameOf(element: Element): string {
  const id =
    element.getAttribute('data-testid') ??
    element.getAttribute('data-component') ??
    element.tagName.toLowerCase();
  return `${id} "${element.textContent.trim().slice(0, 40)}"`;
}

export function assertNothingBelow(wait: Element): void {
  if (process.env.NODE_ENV === 'production') return;
  const check: ReturnType<typeof hotAssert> = hotAssert();
  if (!check.isEnabled()) return;
  const below = contentBelow(wait);
  check.ok(
    below === null,
    `Loading content sits above ${below === null ? '' : nameOf(below)}, which jumps when the load settles. Put the wait last, hold its size, or wait for everything together.`
  );
}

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
    if (wait) assertNothingBelow(wait);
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
