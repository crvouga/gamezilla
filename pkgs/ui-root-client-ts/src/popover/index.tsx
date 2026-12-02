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
    (collectTabbable(panel)[0] ?? panel).focus();
    const onPointerDown = (event: PointerEvent): void => {
      if (contains(panel, event.target)) return;
      if (contains(args.anchor(), event.target)) return;
      args.close('outside');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    const unsubscribe = pushEscapeDismissHandler(() => args.close('escape'));
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      unsubscribe();
    };
  });
}

type PanelSize = { readonly width: number; readonly height: number };

function panelViewport(host: PanelSize, screen: () => PanelSize): PanelSize {
  return {
    width: host.width > 0 ? host.width : screen().width,
    height: host.height > 0 ? host.height : screen().height,
  };
}

function usePanelHeight(
  panel: () => HTMLDivElement | undefined,
  ref: (el: HTMLElement | undefined) => void
): () => number {
  const [height, setHeight] = createSignal(0);
  onSettled(() => {
    const element = panel();
    if (element === undefined) return undefined;
    setHeight(element.getBoundingClientRect().height);
    ref(element);
    return () => ref(undefined);
  });
  return height;
}

function restoreFocus(anchor: HTMLElement | undefined): void {
  if (anchor === undefined) return;
  (collectTabbable(anchor)[0] ?? anchor).focus();
}

function usePanelGeometry(args: {
  anchor: () => LayoutRect;
  placement: () => FloatingMenuPlacement;
  requestedWidth: () => number;
  ref: (el: HTMLElement | undefined) => void;
  panel: () => HTMLDivElement | undefined;
}) {
  const hostFrame = useSurfaceStackHostFrame();
  const layout = useThemeLayout();
  const height = usePanelHeight(args.panel, args.ref);
  const viewport = () => panelViewport(hostFrame(), () => layout.layout());
  const width = (): number => panelWidth(args.requestedWidth(), viewport());
  const position = () =>
    panelPosition(
      args.anchor(),
      args.placement(),
      { width: width(), height: height() },
      viewport()
    );
  return { width, position };
}

function panelWidth(requested: number, viewport: PanelSize): number {
  return Math.min(requested, Math.max(0, viewport.width - 16));
}

function panelPosition(
  anchor: LayoutRect,
  placement: FloatingMenuPlacement,
  size: PanelSize,
  viewport: PanelSize
) {
  return computeFloatingMenuPosition({
    anchor,
    menuHeight: size.height,
    menuWidth: size.width,
    insets: NO_INSETS,
    placement,
    viewport,
  });
}

function PopoverPanel(props: {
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
}): JSX.Element {
  let panel: HTMLDivElement | undefined;
  const { width, position } = usePanelGeometry({
    anchor: () => props.anchor,
    placement: () => props.placement,
    requestedWidth: () => props.width,
    ref: (element) => props.ref(element),
    panel: () => panel,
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
          class="box surfaceEnter absolute z-1 p-ui-lg gap-ui-md rounded-card border border-border bg-surface-overlay shadow-float outline-none"
          style={{
            top: `${position().top}px`,
            left: `${position().left}px`,
            width: `${width()}px`,
          }}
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

/**
 * `Popover` -- a small non-modal panel anchored to the control that opened
 * it: a filter form, a definition, a short set of options. The page behind
 * stays live; nothing is dimmed and focus is not trapped. For a list of
 * commands use `FloatingMenu`; for a task that must be finished or
 * cancelled use `ResponsiveSurface`.
 *
 * - **Trigger**: `trigger` is a render prop. Spread what it is handed onto a
 *   `Pressable` (or any control that takes `onPress` and the ARIA props): it
 *   toggles the panel and carries `aria-haspopup="dialog"`,
 *   `aria-expanded` and `aria-controls`.
 * - **Focus** moves to the first focusable element in the panel (or the
 *   panel) on open, and back to the trigger when Escape or the trigger
 *   closes it. A press outside closes it and leaves focus where it landed.
 * - **Placement** is static (`bottom-start` default) and clamped to the
 *   viewport, the same as `FloatingMenu`; the panel lives in the surface
 *   stack so it paints above the page and below later surfaces.
 * - `open` + `onOpenChange` control it; without `open` it keeps its own state.
 *
 * Visual: the overlay surface, a hairline border, the card radius and the
 * one float shadow. It fades in and settles 4px over 150ms (`.surfaceEnter`)
 * and fades back out from where it stood on close ({@link createPresence});
 * reduced motion shows and hides it at once.
 *
 * @example
 * ```tsx
 * <Popover
 *   label={t`Filters`}
 *   trigger={(trigger) => (
 *     <Pressable {...trigger} paddingX="md" minHeight="control" radius="control">
 *       <Text variant="label">{t`Filters`}</Text>
 *     </Pressable>
 *   )}
 * >
 *   <RadioGroup …>…</RadioGroup>
 * </Popover>
 * ```
 */
function popoverTriggerProps(args: {
  id: string;
  open: () => boolean;
  press: () => void;
}): PopoverTriggerProps {
  return {
    onPress: args.press,
    'aria-haspopup': 'dialog',
    get 'aria-expanded'() {
      return args.open();
    },
    get 'aria-controls'() {
      return args.open() ? args.id : undefined;
    },
  };
}

function usePopoverMotion(args: {
  open: () => boolean;
  anchor: () => HTMLElement | undefined;
  panel: () => HTMLElement | undefined;
  close: (reason: CloseReason) => void;
}) {
  const { presence, shownRect } = usePopoverPresence(args.open, args.anchor);
  usePopoverLifecycle({
    panel: () => (presence.ending() ? undefined : args.panel()),
    anchor: args.anchor,
    close: args.close,
  });
  return { presence, shownRect };
}

function usePopoverPresence(
  open: () => boolean,
  anchor: () => HTMLElement | undefined
) {
  const hostFrame = useSurfaceStackHostFrame();
  const anchorRect = createMemo((): LayoutRect | null => {
    const el = anchor();
    if (!open() || el === undefined) return null;
    return windowRectToHostLocal(measureHostFrame(el), hostFrame());
  });
  const heldRect = createMemo(
    (prev: LayoutRect | null | undefined): LayoutRect | null =>
      anchorRect() ?? prev ?? null
  );
  const presence = createPresence(() => anchorRect() !== null);
  const shownRect = (): LayoutRect | null =>
    presence.mounted() ? heldRect() : null;
  return { presence, shownRect };
}

function PopoverLayer(props: {
  id: string;
  label: string;
  size: PopoverSize | undefined;
  placement: FloatingMenuPlacement | undefined;
  testId: string | undefined;
  shownRect: () => LayoutRect | null;
  ending: boolean;
  setPanel: (el: HTMLElement | undefined) => void;
  presenceRef: (el: HTMLElement) => void;
  children: JSX.Element;
}): JSX.Element {
  return (
    <Show when={props.shownRect()}>
      {(rect) => (
        <SurfaceStackSlot id={props.id} visible>
          <PopoverPanel
            id={props.id}
            label={props.label}
            width={WIDTH[props.size ?? 'md']}
            anchor={rect()}
            placement={props.placement ?? 'bottom-start'}
            testId={props.testId}
            ending={props.ending}
            ref={props.setPanel}
            presenceRef={props.presenceRef}
          >
            {props.children}
          </PopoverPanel>
        </SurfaceStackSlot>
      )}
    </Show>
  );
}

export function Popover(props: PopoverProps): JSX.Element {
  const id = `popover-${createUniqueId()}`;
  const [own, setOwn] = createSignal(untrack(() => props.open ?? false));
  const [panel, setPanel] = createSignal<HTMLElement | undefined>();
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>();
  const open = (): boolean => props.open ?? own();
  const setOpen = (next: boolean): void => {
    setOwn(next);
    props.onOpenChange?.(next);
  };
  const close = (reason: CloseReason): void => {
    if (!open()) return;
    setOpen(false);
    if (reason !== 'outside') restoreFocus(anchor());
  };
  const { presence, shownRect } = usePopoverMotion({
    open,
    anchor,
    panel,
    close,
  });
  const trigger = popoverTriggerProps({
    id,
    open,
    press: () => (open() ? close('trigger') : setOpen(true)),
  });
  return (
    <SdkPopover
      open={open()}
      modal={false}
      dismissible={false}
      onOpenChange={(next) => (next ? setOpen(true) : close('trigger'))}
    >
      <span
        ref={setAnchor}
        class="inline-flex self-start"
        data-component={componentId('PopoverAnchor')}
      >
        {props.trigger(trigger)}
      </span>
      <PopoverLayer
        id={id}
        label={props.label}
        size={props.size}
        placement={props.placement}
        testId={props.testId}
        shownRect={shownRect}
        ending={presence.ending()}
        setPanel={setPanel}
        presenceRef={presence.ref}
      >
        {props.children}
      </PopoverLayer>
    </SdkPopover>
  );
}
