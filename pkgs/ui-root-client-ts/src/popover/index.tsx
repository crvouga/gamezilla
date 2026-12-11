import { componentId } from '@pkgs/ui-root-shared-ts/component-id';
import { pushEscapeDismissHandler } from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';
import { collectTabbable } from '@pkgs/ui-root-shared-ts/focus-trap-logic';
import type { JSX } from '@solidjs/web';
import { PopoverContent, Popover as SdkPopover } from '@ui-sdk/solid/popover';
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  onSettled,
  Show,
  untrack,
} from 'solid-js';
import type { FloatingMenuPlacement } from '../floating-menu-position';
import { computeFloatingMenuPosition } from '../floating-menu-position';
import { observeElementResize } from '../observe-element-resize';
import { OnColorReset } from '../on-color-context/index';
import type { LayoutRect } from '../portal-host-frame';
import { measureHostFrame, windowRectToHostLocal } from '../portal-host-frame';
import { createPresence, endingStyleAttr } from '../presence';
import {
  SurfaceStackSlot,
  useSurfaceStackHostFrame,
} from '../surface-stack/index';
import { useThemeLayout } from '../theme-context/index';

export type PopoverTriggerProps = {
  readonly onPress: () => void;
  readonly 'aria-haspopup': 'dialog';
  readonly 'aria-expanded': boolean;
  readonly 'aria-controls': string | undefined;
};

export type PopoverSize = 'sm' | 'md' | 'lg';

export type PopoverProps = {
  /** The control that opens the panel. */
  trigger: (trigger: PopoverTriggerProps) => JSX.Element;
  /** Panel content. */
  children: JSX.Element;
  /** Accessible name of the panel. */
  label: string;
  openCue?: 'menu-open' | 'picker-open';
  anchorWidth?: 'content' | 'fill';
  /** Default `bottom-start`. */
  placement?: FloatingMenuPlacement | undefined;
  /** Default `md`. */
  size?: PopoverSize | undefined;
  /** Open state, when the caller owns it. */
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** Rendered as `data-testid` on the panel. */
  testId?: string | undefined;
};

const WIDTH: Readonly<Record<PopoverSize, number>> = {
  sm: 240,
  md: 320,
  lg: 400,
};

const NO_INSETS = { top: 0, bottom: 0 };

type CloseReason = 'escape' | 'trigger' | 'outside';

function contains(root: Element | undefined, target: EventTarget | null) {
  return root !== undefined && target instanceof Node && root.contains(target);
}

function usePopoverLifecycle(args: {
  panel: () => HTMLElement | undefined;
  anchor: () => HTMLElement | undefined;
  close: (reason: CloseReason) => void;
}): void {
  createEffect(args.panel, (panel) => {
    if (panel === undefined) return undefined;
    if (!panel.contains(document.activeElement))
      (collectTabbable(panel)[0] ?? panel).focus();
    const onPointerDown = (event: PointerEvent): void => {
      if (!panel.isConnected) return;
      if (contains(panel, event.target)) return;
      if (contains(args.anchor(), event.target)) return;
      args.close('outside');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    const unsubscribe = pushEscapeDismissHandler(
      () => args.close('escape'),
      () => panel.isConnected
    );
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      unsubscribe();
    };
  });
}

function popoverViewport(
  host: { readonly width: number; readonly height: number },
  layoutSize: { readonly width: number; readonly height: number }
): { readonly width: number; readonly height: number } {
  return {
    width: host.width > 0 ? host.width : layoutSize.width,
    height: host.height > 0 ? host.height : layoutSize.height,
  };
}

function popoverGeometry(args: {
  anchor: LayoutRect;
  placement: FloatingMenuPlacement;
  requestedWidth: number;
  menuHeight: number;
  viewport: { readonly width: number; readonly height: number };
}): {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly maxHeight: number;
} {
  const width = Math.min(
    args.requestedWidth,
    Math.max(0, args.viewport.width - 16)
  );
  const position = computeFloatingMenuPosition({
    anchor: args.anchor,
    menuHeight: args.menuHeight,
    menuWidth: width,
    insets: NO_INSETS,
    placement: args.placement,
    viewport: args.viewport,
  });
  return {
    top: position.top,
    left: position.left,
    width,
    maxHeight: Math.max(0, args.viewport.height - 16),
  };
}

function popoverStyle(geometry: {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly maxHeight: number;
}): JSX.CSSProperties {
  return {
    top: `${geometry.top}px`,
    left: `${geometry.left}px`,
    width: `${geometry.width}px`,
    'max-height': `${geometry.maxHeight}px`,
  };
}

type PopoverPanelProps = {
  id: string;
  label: string;
  width: number;
  anchor: LayoutRect;
  placement: FloatingMenuPlacement;
  testId: string | undefined;
  ending: boolean;
  ref: (el: HTMLElement | undefined) => void;
  presenceRef: (el: HTMLElement) => void;
  children: JSX.Element;
};

function PopoverPanel(props: PopoverPanelProps): JSX.Element {
  const hostFrame = useSurfaceStackHostFrame();
  const layout = useThemeLayout();
  const [height, setHeight] = createSignal(0);
  let panel: HTMLDivElement | undefined;
  onSettled(() => {
    if (panel === undefined) return undefined;
    const element = panel;
    const measure = (): void => {
      setHeight(element.offsetHeight);
    };
    measure();
    props.ref(element);
    const stop = observeElementResize(element, measure);
    return () => {
      stop();
      props.ref(undefined);
    };
  });
  const geometry = () =>
    popoverGeometry({
      anchor: props.anchor,
      placement: props.placement,
      requestedWidth: props.width,
      menuHeight: height(),
      viewport: popoverViewport(hostFrame(), layout.layout()),
    });
  return (
    <div
      class="box absolute inset-0 boxNone"
      ref={props.presenceRef}
      data-ending-style={endingStyleAttr(props.ending)}
      inert={props.ending}
    >
      <OnColorReset>
        <PopoverContent
          inline
          initialFocus="none"
          finalFocus="none"
          ref={(el) => {
            panel = el;
          }}
          class="box surfaceEnter absolute z-1 overflow-y-auto p-ui-lg gap-ui-md rounded-card border border-border bg-surface-overlay shadow-float outline-none"
          style={popoverStyle(geometry())}
          id={props.id}
          data-testid={props.testId}
          data-component={componentId('Popover')}
          aria-label={props.label}
          tabindex={-1}
        >
          {props.children}
        </PopoverContent>
      </OnColorReset>
    </div>
  );
}

function popoverTrigger(args: {
  id: string;
  open: () => boolean;
  close: (reason: CloseReason) => void;
  setOpen: (next: boolean) => void;
}): PopoverTriggerProps {
  return {
    onPress: () => (args.open() ? args.close('trigger') : args.setOpen(true)),
    'aria-haspopup': 'dialog',
    get 'aria-expanded'() {
      return args.open();
    },
    get 'aria-controls'() {
      return args.open() ? args.id : undefined;
    },
  };
}

function PopoverPanelSlot(props: {
  id: string;
  rect: LayoutRect;
  label: string;
  size: PopoverSize | undefined;
  placement: FloatingMenuPlacement | undefined;
  testId: string | undefined;
  ending: boolean;
  setPanel: (el: HTMLElement | undefined) => void;
  presenceRef: (el: HTMLElement) => void;
  children: JSX.Element;
}): JSX.Element {
  return (
    <SurfaceStackSlot id={props.id} visible>
      <PopoverPanel
        id={props.id}
        label={props.label}
        width={WIDTH[props.size ?? 'md']}
        anchor={props.rect}
        placement={props.placement ?? 'bottom-start'}
        testId={props.testId}
        ending={props.ending}
        ref={props.setPanel}
        presenceRef={props.presenceRef}
      >
        {props.children}
      </PopoverPanel>
    </SurfaceStackSlot>
  );
}

function createPopoverPresence(args: {
  anchor: () => HTMLElement | undefined;
  open: () => boolean;
  hostFrame: ReturnType<typeof useSurfaceStackHostFrame>;
  openCue: () => PopoverProps['openCue'];
}) {
  const anchorRect = createMemo((): LayoutRect | null => {
    const el = args.anchor();
    if (!args.open() || el === undefined) return null;
    return windowRectToHostLocal(
      measureHostFrame(collectTabbable(el)[0] ?? el),
      args.hostFrame()
    );
  });
  const heldRect = createMemo(
    (prev: LayoutRect | null | undefined): LayoutRect | null =>
      anchorRect() ?? prev ?? null
  );
  const presence = createPresence(() => anchorRect() !== null, {
    get open() {
      return args.openCue() ?? 'menu-open';
    },
  });
  const shownRect = (): LayoutRect | null =>
    presence.mounted() ? heldRect() : null;
  return { presence, shownRect };
}

function createPopoverOpenState(props: PopoverProps) {
  const [own, setOwn] = createSignal(untrack(() => props.open ?? false));
  const open = (): boolean => props.open ?? own();
  const setOpen = (next: boolean): void => {
    setOwn(next);
    props.onOpenChange?.(next);
  };
  return { open, setOpen };
}

function PopoverTriggerView(props: {
  trigger: (trigger: PopoverTriggerProps) => JSX.Element;
  triggerProps: PopoverTriggerProps;
}): JSX.Element {
  return <>{props.trigger(props.triggerProps)}</>;
}

function PopoverAnchor(props: {
  anchorWidth: PopoverProps['anchorWidth'];
  setAnchor: (el: HTMLElement) => void;
  trigger: (trigger: PopoverTriggerProps) => JSX.Element;
  triggerProps: PopoverTriggerProps;
}): JSX.Element {
  return (
    <span
      ref={props.setAnchor}
      class={
        props.anchorWidth === 'fill' ? 'box w-full' : 'inline-flex self-start'
      }
      data-component={componentId('PopoverAnchor')}
    >
      <PopoverTriggerView
        trigger={props.trigger}
        triggerProps={props.triggerProps}
      />
    </span>
  );
}

/** Opens a labelled panel next to the control that triggered it. */
export function Popover(props: PopoverProps): JSX.Element {
  const id = `popover-${createUniqueId()}`;
  const hostFrame = useSurfaceStackHostFrame();
  const [panel, setPanel] = createSignal<HTMLElement | undefined>();
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>();
  const { open, setOpen } = createPopoverOpenState(props);
  const close = (reason: CloseReason): void => {
    if (!open()) return;
    setOpen(false);
    const el = anchor();
    if (reason !== 'outside' && el !== undefined) {
      (collectTabbable(el)[0] ?? el).focus();
    }
  };
  const { presence, shownRect } = createPopoverPresence({
    anchor,
    open,
    hostFrame,
    openCue: () => props.openCue,
  });
  usePopoverLifecycle({
    panel: () => (presence.ending() ? undefined : panel()),
    anchor,
    close,
  });
  const trigger = popoverTrigger({ id, open, close, setOpen });
  return (
    <SdkPopover
      open={open()}
      modal={false}
      dismissible={false}
      onOpenChange={(next) => (next ? setOpen(true) : close('trigger'))}
    >
      <PopoverAnchor
        anchorWidth={props.anchorWidth}
        setAnchor={setAnchor}
        trigger={props.trigger}
        triggerProps={trigger}
      />
      <Show when={shownRect()}>
        {(rect) => (
          <PopoverPanelSlot
            id={id}
            rect={rect()}
            label={props.label}
            size={props.size}
            placement={props.placement}
            testId={props.testId}
            ending={presence.ending()}
            setPanel={setPanel}
            presenceRef={presence.ref}
          >
            {props.children}
          </PopoverPanelSlot>
        )}
      </Show>
    </SdkPopover>
  );
}
