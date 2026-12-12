import { type JSX, Portal } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import {
  useContainedPortalHost,
  useOverlayPortalHostFrame,
} from '../overlay-portal/index';
import { useThemeLayout } from '../theme-context/index';
import type { TooltipPlacement } from '../tooltip/index';
import styles from '../tooltip/tooltip.module.css';

function computeTooltipPosition(args: {
  readonly rect: DOMRect;
  readonly size: DOMRect;
  readonly placement: TooltipPlacement;
  readonly boundsWidth: number;
  readonly boundsHeight: number;
}): JSX.CSSProperties {
  const { rect, size, placement, boundsWidth, boundsHeight } = args;
  const above = placement.startsWith('top');
  let left = rect.left + (rect.width - size.width) / 2;
  if (placement.endsWith('-start')) left = rect.left;
  if (placement.endsWith('-end')) left = rect.right - size.width;
  let top = above ? rect.top - size.height - 6 : rect.bottom + 6;
  if (placement === 'left') {
    left = rect.left - size.width - 8;
    top = rect.top + (rect.height - size.height) / 2;
  }
  const x = Math.max(8, Math.min(left, boundsWidth - size.width - 8));
  const y = Math.max(8, Math.min(top, boundsHeight - size.height - 8));
  return { translate: `${x}px ${y}px` };
}

function useFloatingTooltipPosition(args: {
  readonly visible: () => boolean;
  readonly anchor: () => HTMLElement | undefined;
  readonly placement: () => TooltipPlacement;
  readonly bubble: () => HTMLDivElement | undefined;
}): () => JSX.CSSProperties {
  const containedPortalHost = useContainedPortalHost();
  const hostFrame = useOverlayPortalHostFrame();
  const { layout } = useThemeLayout();
  const [position, setPosition] = createSignal<JSX.CSSProperties>({});
  const shown = () =>
    args.visible()
      ? {
          anchor: args.anchor(),
          placement: args.placement(),
          contained: containedPortalHost(),
          frame: hostFrame(),
          viewport: layout(),
        }
      : undefined;
  createEffect(shown, (tip) => {
    if (tip === undefined) return undefined;
    const { anchor, placement, contained, frame, viewport } = tip;
    const boundsWidth =
      contained !== undefined && frame.width > 0 ? frame.width : viewport.width;
    const boundsHeight =
      contained !== undefined && frame.height > 0
        ? frame.height
        : viewport.height;
    const update = () => {
      const rect = anchor?.getBoundingClientRect();
      const el = args.bubble();
      if (!rect || !el) return;
      setPosition(
        computeTooltipPosition({
          rect,
          size: el.getBoundingClientRect(),
          placement,
          boundsWidth,
          boundsHeight,
        })
      );
    };
    update();
    const scrollTarget = contained?.parentElement ?? anchor?.ownerDocument;
    scrollTarget?.addEventListener('scroll', update, true);
    return () => {
      scrollTarget?.removeEventListener('scroll', update, true);
    };
  });
  return position;
}

/**
 * Portal bubble anchored to a host element. Tooltip owns visibility and accessible association; position follows scrolling and layout changes and listeners are cleaned up on disposal.
 */
export function FloatingTooltip(props: {
  anchor: () => HTMLElement | undefined;
  visible: () => boolean;
  placement: () => TooltipPlacement;
  children: JSX.Element;
}) {
  const containedPortalHost = useContainedPortalHost();
  let bubble: HTMLDivElement | undefined;
  const position = useFloatingTooltipPosition({
    visible: () => props.visible(),
    anchor: () => props.anchor(),
    placement: () => props.placement(),
    bubble: () => bubble,
  });
  return (
    <Portal mount={containedPortalHost() ?? document.body}>
      <div
        ref={bubble}
        class={[
          'box fixed left-0 top-0 pointer-events-none w-max max-w-full',
          { [styles['floating-layer'] ?? '']: true },
        ]}
        style={position()}
        data-component="FloatingTooltip"
      >
        {props.children}
      </div>
    </Portal>
  );
}
