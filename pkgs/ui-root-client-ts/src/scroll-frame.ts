import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { SurfaceTone } from '@pkgs/ui-root-shared-ts/token-names';
import type { JSX } from '@solidjs/web';
import type { ContentEdgePadding } from './content-edge-padding/index';
import { resolveFlushEdgeStyles } from './content-edge-padding/index';
import {
  flexItemClass,
  type RegionKind,
  regionClass,
  spaced,
} from './layout-classes';
import type { FlexItemProps } from './layout-props';

export type ScrollMaxHeight = 'sm' | 'md' | 'lg';

export type ScrollRole =
  | 'region'
  | 'group'
  | 'list'
  | 'listbox'
  | 'tablist'
  | 'tree';

export type ScrollFrameProps = FlexItemProps & {
  /** Cap the scroller height; it scrolls past it. */
  maxHeight?: ScrollMaxHeight | undefined;
  /** What the scroller is: the `canvas` it sits on, a `panel` or a `well`. Default transparent. */
  kind?: RegionKind | undefined;
  /** Fill role. Design-system internals only; screens choose a `kind`. */
  tone?: SurfaceTone | undefined;
  /**
   * When inside a padded shell, cancel edge padding so the scrollbar is flush.
   * Default `true`.
   */
  flushEdge?: boolean | undefined;
  /**
   * With `flushEdge`, re-apply the shell's side padding inside the scroller.
   * `false` lets the rows run edge to edge. Default `true`.
   */
  edgeInset?: boolean | undefined;
  id?: string | undefined;
  role?: ScrollRole | undefined;
  'aria-label'?: string | undefined;
  'aria-labelledby'?: string | undefined;
  /** `0` makes a scroll region reachable by keyboard. */
  tabIndex?: number | undefined;
  onScroll?: JSX.EventHandler<HTMLDivElement, Event> | undefined;
  onKeyDown?: JSX.EventHandler<HTMLDivElement, KeyboardEvent> | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-testid`, …). */
  dataSet?: ComponentDataSet | undefined;
  /** Scroller element ref (call `scrollTo` / read `scrollTop`). */
  ref?: ((el: HTMLDivElement) => void) | undefined;
};

const MAX_HEIGHT: Readonly<Record<ScrollMaxHeight, string>> = {
  sm: 'max-h-48',
  md: 'max-h-90',
  lg: 'max-h-120',
};

export function scrollFrameClass(frame: ScrollFrameProps): string {
  return spaced([
    flexItemClass(frame),
    frame.maxHeight === undefined ? undefined : MAX_HEIGHT[frame.maxHeight],
    regionClass(frame.kind, frame.tone),
  ]);
}

export function scrollFlush(
  edge: ContentEdgePadding | null,
  frame: ScrollFrameProps
): {
  contentClass: string | undefined;
  wrapperClass: string | undefined;
  wrapperStyle: JSX.CSSProperties | undefined;
} {
  const flush = resolveFlushEdgeStyles(edge, {
    flushEdge: frame.flushEdge ?? true,
    inset: frame.edgeInset ?? true,
  });
  return {
    contentClass: flush.contentClass,
    wrapperClass:
      flush.wrapperClass === undefined
        ? undefined
        : spaced([
            flush.wrapperClass,
            frame.grow === true ? 'flex-1 min-h-0' : undefined,
          ]),
    wrapperStyle: flush.contentStyle,
  };
}

export function scrollHandlers(frame: ScrollFrameProps): {
  onScroll: JSX.EventHandler<HTMLDivElement, Event>;
  onKeyDown: JSX.EventHandler<HTMLDivElement, KeyboardEvent>;
} {
  return {
    onScroll: (event) => frame.onScroll?.(event),
    onKeyDown: (event) => frame.onKeyDown?.(event),
  };
}
