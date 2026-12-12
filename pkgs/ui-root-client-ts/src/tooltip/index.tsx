import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import {
  claimActiveTooltip,
  releaseActiveTooltip,
} from '@pkgs/ui-root-shared-ts/tooltip-coordinator';
import type { JSX } from '@solidjs/web';
import { Tooltip as SdkTooltip, TooltipTrigger } from '@ui-sdk/solid/tooltip';
import {
  createContext,
  createEffect,
  createSignal,
  createUniqueId,
  onCleanup,
  Show,
  untrack,
  useContext,
} from 'solid-js';
import { FloatingTooltip } from '../floating-tooltip/index';
import { useHoverCapable } from '../media-query';
import styles from './tooltip.module.css';

export type TooltipPlacement =
  | 'left'
  | 'top'
  | 'bottom'
  | 'top-start'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-end';

export type TooltipProps = {
  label: JSX.Element;
  children: JSX.Element;
  /** Static placement. Defaults to centered `bottom`. */
  placement?: TooltipPlacement | undefined;
  /** Portal the label beyond clipping containers. */
  floating?: boolean | undefined;
  /**
   * When true, keyboard `:focus-visible` also shows the bubble. Defaults to
   * true for standalone tooltips; IconButton hover-mode passes false.
   */
  enableFocus?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function tooltipSide(placement: TooltipPlacement): 'top' | 'bottom' | 'left' {
  if (placement === 'left') return 'left';
  return placement.startsWith('top') ? 'top' : 'bottom';
}

function tooltipAlign(
  placement: TooltipPlacement
): 'start' | 'center' | 'end' | undefined {
  if (placement === 'left') return undefined;
  if (placement.endsWith('-start')) return 'start';
  if (placement.endsWith('-end')) return 'end';
  return 'center';
}

export type TooltipController = {
  show: () => void;
  hide: () => void;
  id: string;
  visible: () => boolean;
};

const TooltipContext = createContext<TooltipController | null>(null);

export function useTooltipTrigger(): TooltipController | null {
  return useContext(TooltipContext);
}

function dismissOnEscape(
  event: KeyboardEvent,
  controller: TooltipController
): void {
  if (event.key === 'Escape' && controller.visible()) {
    event.stopPropagation();
    controller.hide();
  }
}

function TooltipAnchor(props: {
  controller: TooltipController;
  enableFocus: boolean | undefined;
  placement: () => TooltipPlacement;
  label: JSX.Element;
  dataSet: ComponentDataSet | undefined;
  children: JSX.Element;
  floating: boolean | undefined;
}): JSX.Element {
  const hoverCapable = useHoverCapable();
  let anchor: HTMLElement | undefined;
  return (
    <TooltipTrigger
      render={(attrs) => (
        <div
          {...attrs}
          role="group"
          tabindex={undefined}
          aria-describedby={props.controller.id}
        />
      )}
      ref={(element) => {
        anchor = element;
      }}
      aria-label={typeof props.label === 'string' ? props.label : undefined}
      class={['box', { [styles['anchor'] ?? '']: true }]}
      onMouseEnter={() => {
        if (hoverCapable()) props.controller.show();
      }}
      onMouseLeave={() => {
        if (hoverCapable()) props.controller.hide();
      }}
      onPointerDown={() => props.controller.hide()}
      onFocusIn={(event) => {
        if (props.enableFocus === false) return;
        const target = event.target;
        if (target instanceof HTMLElement && target.matches(':focus-visible')) {
          props.controller.show();
        }
      }}
      onFocusOut={() => {
        if (props.enableFocus === false) return;
        props.controller.hide();
      }}
      onKeyDown={(event) => dismissOnEscape(event, props.controller)}
    >
      {props.children}
      <TooltipSlot
        controller={props.controller}
        placement={props.placement}
        label={props.label}
        dataSet={props.dataSet}
        floating={props.floating}
        anchor={() => anchor}
      />
    </TooltipTrigger>
  );
}

function TooltipSlot(props: {
  controller: TooltipController;
  placement: () => TooltipPlacement;
  label: JSX.Element;
  dataSet: ComponentDataSet | undefined;
  floating: boolean | undefined;
  anchor: () => HTMLElement | undefined;
}): JSX.Element {
  const bubble = () => (
    <TooltipBubble
      controller={props.controller}
      placement={props.placement}
      label={props.label}
      dataSet={props.dataSet}
      floating={props.floating}
    />
  );
  return (
    <Show when={props.floating} fallback={bubble()}>
      <FloatingTooltip
        anchor={props.anchor}
        visible={props.controller.visible}
        placement={props.placement}
      >
        {bubble()}
      </FloatingTooltip>
    </Show>
  );
}

const EDGE_MARGIN_PX = 8;

export function tooltipEdgeShift(
  bubble: { readonly left: number; readonly right: number },
  viewportWidth: number
): number {
  const min = EDGE_MARGIN_PX;
  const max = viewportWidth - EDGE_MARGIN_PX;
  if (bubble.left < min) return min - bubble.left;
  if (bubble.right > max)
    return Math.max(max - bubble.right, min - bubble.left);
  return 0;
}

function inlinePlacementClasses(
  placement: TooltipPlacement,
  inline: boolean
): Record<string, boolean> {
  const side = tooltipSide(placement);
  const align = tooltipAlign(placement);
  const flags = {
    left: placement === 'left',
    top: side === 'top',
    bottom: side === 'bottom',
    start: align === 'start',
    center: align === 'center',
    end: align === 'end',
  };
  return Object.fromEntries(
    Object.entries(flags).map(([name, on]): [string, boolean] => [
      styles[name] ?? '',
      inline && on,
    ])
  );
}

function bubbleClassMap(args: {
  floating: boolean | undefined;
  placement: TooltipPlacement;
  open: boolean;
}): Record<string, boolean> {
  const inline = args.floating !== true;
  return {
    [styles['bubble'] ?? '']: inline,
    [styles['floating'] ?? '']: !inline,
    ...inlinePlacementClasses(args.placement, inline),
    [styles['open'] ?? '']: args.open,
  };
}

function realignBubble(
  bubble: HTMLDivElement | undefined,
  currentShift: number,
  setShift: (value: number) => void
): void {
  const view = bubble?.ownerDocument.defaultView;
  if (bubble === undefined || view == null) return;
  const rect = bubble.getBoundingClientRect();
  if (rect.width === 0) return;
  const placed = {
    left: rect.left - currentShift,
    right: rect.right - currentShift,
  };
  setShift(tooltipEdgeShift(placed, view.innerWidth));
}

function TooltipBubble(props: {
  controller: TooltipController;
  placement: () => TooltipPlacement;
  label: JSX.Element;
  dataSet: ComponentDataSet | undefined;
  floating: boolean | undefined;
}) {
  let bubble: HTMLDivElement | undefined;
  const [shift, setShift] = createSignal(0);
  createEffect(
    () => props.controller.visible() && props.floating !== true,
    (opened) => {
      if (opened) realignBubble(bubble, untrack(shift), setShift);
    }
  );
  return (
    <div
      ref={bubble}
      style={{ translate: shift() === 0 ? undefined : `${shift()}px 0` }}
      class={[
        'box bg-surface-overlay border border-border shadow-float rounded-sm px-2 py-1 w-max max-w-60',
        bubbleClassMap({
          floating: props.floating,
          placement: props.placement(),
          open: props.controller.visible(),
        }),
      ]}
      {...dataAttrs({ component: 'Tooltip', ...props.dataSet })}
      id={props.controller.id}
      role="tooltip"
      aria-hidden={props.controller.visible() ? undefined : 'true'}
    >
      <p class="text textFootnote line-clamp-2 text-text text-center">
        {props.label}
      </p>
    </div>
  );
}

/**
 * `Tooltip` -- lightweight label popup for icon affordances.
 *
 * Shows on pointer hover when {@link useHoverCapable} is true and on keyboard
 * focus of the wrapped control (any device). The bubble stays mounted while
 * hidden so `aria-describedby` on the control always resolves. Position is
 * static via `placement`, slid sideways as it opens when it would cross the
 * screen's edge, unless `floating` portals it outside clipping hosts and
 * positions it within the viewport.
 * Controls inside read {@link useTooltipTrigger} for `show` / `hide` / `id`.
 *
 * The bubble floats above content like a menu: the `surface-overlay` fill,
 * one hairline, a 4px radius and `shadow-float`, with a `textFootnote`
 * label in full text color, at most 240px wide and two lines. It fades in
 * over 150ms; reduced motion shows it at once.
 */
export function Tooltip(props: TooltipProps): JSX.Element {
  const id = `ui-tooltip-${createUniqueId()}`;
  const [visible, setVisible] = createSignal(false);

  const dismiss = (): void => {
    setVisible(false);
  };
  const hide = (): void => {
    dismiss();
    releaseActiveTooltip(dismiss);
  };
  const show = (): void => {
    claimActiveTooltip(dismiss);
    setVisible(true);
  };
  onCleanup(() => releaseActiveTooltip(dismiss));

  const controller: TooltipController = { show, hide, id, visible };
  const placement = (): TooltipPlacement => props.placement ?? 'bottom';

  return (
    <SdkTooltip
      open={visible()}
      type="description"
      delay={0}
      closeDelay={0}
      onOpenChange={(next, details) => {
        if (
          details.reason === 'imperative' ||
          details.reason === 'escape-key'
        ) {
          if (next) show();
          else hide();
        } else details.cancel();
      }}
    >
      <TooltipContext value={controller}>
        <TooltipAnchor
          controller={controller}
          enableFocus={props.enableFocus}
          placement={placement}
          label={props.label}
          dataSet={props.dataSet}
          floating={props.floating}
        >
          {props.children}
        </TooltipAnchor>
      </TooltipContext>
    </SdkTooltip>
  );
}
