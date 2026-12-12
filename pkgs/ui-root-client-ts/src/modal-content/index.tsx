import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { ModalSize } from '@pkgs/ui-root-shared-ts/modal-size';
import {
  MODAL_CONTENT_MARGIN_STEP,
  resolveModalLayoutMaxHeight,
  resolveModalLayoutWidth,
} from '@pkgs/ui-root-shared-ts/modal-size';
import { spacing } from '@pkgs/ui-root-shared-ts/scale';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { ContentEdgePaddingProvider } from '../content-edge-padding/index';
import { useModalDismissSwipe } from '../modal-title-id/index';
import { OnColorReset } from '../on-color-context/index';
import { useThemeLayout } from '../theme-context/index';

export const MODAL_CONTENT_PADDING_STEP = 5;

const MODAL_HEIGHT_PX: Record<ModalSize, number> = {
  small: 240,
  medium: 360,
  large: 560,
  fullWidth: 720,
};

export type ModalContentProps = {
  /** Default `medium`. Clamped to the layout width; cannot be overridden via style. */
  size?: ModalSize | undefined;
  /**
   * A confirmation stacked over another surface: keeps a further inset on
   * narrow layouts so it reads as its own, narrower dialog. Default `false`.
   */
  inset?: boolean | undefined;
  /**
   * Content-sized by default; stable reserves the size bucket across tab
   * changes; full takes all the height it may, for content that keeps arriving.
   */
  height?: 'content' | 'stable' | 'full' | undefined;
  /** Optional max height in px (e.g. tall inspector modals). */
  maxHeight?: number | undefined;
  /**
   * When `false`, omit the default inset so a parent can own content padding
   * (e.g. {@link ResponsiveSurface} flush-scroll shells). Default `true`.
   */
  padded?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  edge?: 'side' | 'bottom' | undefined;
  children?: JSX.Element | undefined;
};

export function useModalContentMaxHeight(
  maxHeight: () => number | undefined
): () => number {
  const layout = useThemeLayout();
  const marginPx = spacing[MODAL_CONTENT_MARGIN_STEP];
  return () => {
    const viewportMax = resolveModalLayoutMaxHeight(
      layout.layout().height,
      marginPx
    );
    const wanted = maxHeight();
    return wanted === undefined ? viewportMax : Math.min(wanted, viewportMax);
  };
}

function modalHeight(
  props: ModalContentProps,
  maxHeightPx: number
): string | undefined {
  if (props.edge === 'side') return '100%';
  if (props.height === 'full') return `${maxHeightPx}px`;
  return props.height === 'stable'
    ? `${MODAL_HEIGHT_PX[props.size ?? 'medium']}px`
    : undefined;
}

function modalContentStyle(args: {
  readonly props: ModalContentProps;
  readonly maxWidthPx: number;
  readonly maxHeightPx: number;
  readonly swipeStyle: JSX.CSSProperties | undefined;
}): JSX.CSSProperties {
  const { props, maxWidthPx, maxHeightPx, swipeStyle } = args;
  return {
    height: modalHeight(props, maxHeightPx),
    'max-width': props.edge === 'bottom' ? '100%' : `${maxWidthPx}px`,
    'max-height':
      props.edge === 'side' && props.maxHeight === undefined
        ? '100%'
        : `${maxHeightPx}px`,
    ...swipeStyle,
  };
}

/**
 * `ModalContent` -- the centered dialog.
 *
 * The raised `surface-elevated` fill, the 20px `sheet` radius and the one
 * `shadow-float`, because a dialog floats above the page; no hairline, tone
 * and shadow separate it from the scrim. Enters with a 200ms fade and slight
 * scale (`.dialogEnter`) and leaves the same way in 150ms while
 * {@link ModalRoot} holds it; still under reduced motion.
 *
 * Width is controlled only via {@link ModalSize} buckets (see
 * {@link resolveModalLayoutWidth}), clamped to the layout width. The card
 * uses `width: 100%` with `maxWidth` so it shrinks on narrow viewports.
 * Never pass a custom width through `style`.
 */
export function ModalContent(props: ModalContentProps): JSX.Element {
  const layout = useThemeLayout();
  const swipe = useModalDismissSwipe();
  const marginPx = spacing[MODAL_CONTENT_MARGIN_STEP];
  const padded = (): boolean => props.padded ?? true;
  const maxWidthPx = (): number =>
    resolveModalLayoutWidth(
      props.size ?? 'medium',
      layout.layout().width,
      marginPx,
      props.inset ?? false
    );
  const maxHeightPx = useModalContentMaxHeight(() => props.maxHeight);
  return (
    <OnColorReset>
      <div
        ref={(el) => swipe?.surfaceRef(el)}
        class={[
          'box w-full overflow-y-auto bg-surface-elevated shadow-float',
          props.edge === 'bottom'
            ? 'sheetBottomEnter rounded-t-sheet'
            : props.edge === 'side'
              ? 'sheetSideEnter'
              : 'dialogEnter rounded-sheet self-center',
          { 'p-5': padded() },
        ]}
        {...dataAttrs({
          component: 'ModalContent',
          size: props.size ?? 'medium',
          ...props.dataSet,
        })}
        {...swipe?.attrs()}
        style={modalContentStyle({
          props,
          maxWidthPx: maxWidthPx(),
          maxHeightPx: maxHeightPx(),
          swipeStyle: swipe?.style(),
        })}
      >
        <Show when={padded()} fallback={props.children}>
          <ContentEdgePaddingProvider
            step={MODAL_CONTENT_PADDING_STEP}
            bottomStep={MODAL_CONTENT_PADDING_STEP}
          >
            {props.children}
          </ContentEdgePaddingProvider>
        </Show>
      </div>
    </OnColorReset>
  );
}
