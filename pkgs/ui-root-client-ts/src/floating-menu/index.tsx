import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { pushEscapeDismissHandler } from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';
import { nextMenuItemIndex } from '@pkgs/ui-root-shared-ts/floating-menu-keyboard';
import type { JSX } from '@solidjs/web';
import { Popover, PopoverContent } from '@ui-sdk/solid/popover';
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  Show,
} from 'solid-js';
import type {
  FloatingMenuContent,
  FloatingMenuContentRow,
  FloatingMenuItemRow,
} from '../floating-menu-content';
import { estimateFloatingMenuHeight } from '../floating-menu-estimate-height';
import {
  FloatingMenuDivider,
  FloatingMenuHeader,
  FloatingMenuItem,
} from '../floating-menu-parts/index';
import type {
  FloatingMenuInsets,
  FloatingMenuPlacement,
  FloatingMenuPosition,
} from '../floating-menu-position';
import { computeFloatingMenuPosition } from '../floating-menu-position';
import { moveFocus } from '../move-focus';
import { OnColorReset } from '../on-color-context/index';
import type { LayoutRect } from '../portal-host-frame';
import { measureHostFrame, windowRectToHostLocal } from '../portal-host-frame';
import { createPresence, endingStyleAttr } from '../presence';
import {
  SurfaceStackSlot,
  useIsTopSurface,
  useSurfaceStackHostFrame,
} from '../surface-stack/index';
import { useThemeLayout } from '../theme-context/index';

export const FLOATING_MENU_DEFAULT_WIDTH = 260;

const ELEMENT_LAYOUT_EVENT = 'ui-testing:element-layout';

const NO_INSETS: FloatingMenuInsets = { top: 0, bottom: 0 };

export type FloatingMenuAnchor = LayoutRect | HTMLElement | null;

export type FloatingMenuProps = {
  open: boolean;
  onClose: () => void;
  anchor: FloatingMenuAnchor;
  /** Static placement. Defaults to `bottom-end`. */
  placement?: FloatingMenuPlacement | undefined;
  /** Safe-area insets to keep clear of. Defaults to none. */
  insets?: FloatingMenuInsets | undefined;
  width?: number | undefined;
  /** Panel body: optional header + rows (items and dividers). */
  content: FloatingMenuContent;
  /** Accessible name for the menu. */
  label?: string | undefined;
  /**
   * One plain sentence in a card of its own under the menu, outside its
   * items: why an item could not do what it offered. The caller says it
   * aloud through a status region that outlives the menu.
   */
  notice?: string | undefined;
  /** Stable surface-stack id. Defaults to a generated unique id. */
  stackId?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function resolveAnchorRect(anchor: FloatingMenuAnchor): LayoutRect | null {
  if (anchor === null) return null;
  return anchor instanceof Element ? measureHostFrame(anchor) : anchor;
}

function menuItems(host: HTMLElement): HTMLElement[] {
  const nodes = host.querySelectorAll<HTMLElement>(
    '[role="menuitem"]:not(:disabled)'
  );
  return Array.from(nodes);
}

function useMenuFocus(
  host: () => HTMLElement | undefined,
  active: () => boolean,
  onClose: () => void
): void {
  createEffect(createMemo(active), (isActive) => {
    const el = host();
    if (!isActive || el === undefined) return undefined;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    moveFocus(menuItems(el)[0] ?? el);
    const unsubscribe = pushEscapeDismissHandler(onClose);
    return () => {
      unsubscribe();
      const now = document.activeElement;
      if (now === null || now === document.body || el.contains(now))
        moveFocus(previous);
    };
  });
}

function onMenuKeyDown(host: HTMLElement, ev: KeyboardEvent): void {
  const items = menuItems(host);
  const current =
    document.activeElement instanceof HTMLElement
      ? items.indexOf(document.activeElement)
      : -1;
  const next = nextMenuItemIndex({ key: ev.key, current, count: items.length });
  if (next === null) return;
  ev.preventDefault();
  items[next]?.focus();
}

function StableFloatingMenuRow(props: {
  id: string;
  rows: readonly FloatingMenuContentRow[];
  onSelect: (row: FloatingMenuItemRow) => void;
}): JSX.Element {
  const item = createMemo(() => {
    const row = props.rows.find((row) => row.id === props.id);
    return row?.type === 'item' ? row : undefined;
  });
  return (
    <Show when={item()} fallback={<FloatingMenuDivider />}>
      {(row) => <FloatingMenuItem row={row()} onSelect={props.onSelect} />}
    </Show>
  );
}

function FloatingMenuRows(props: {
  content: FloatingMenuContent;
  onClose: () => void;
}): JSX.Element {
  return (
    <>
      <Show when={props.content.header}>
        {(header) => <FloatingMenuHeader header={header()} />}
      </Show>
      <For each={props.content.rows.map((row) => row.id)}>
        {(id) => (
          <StableFloatingMenuRow
            id={id}
            rows={props.content.rows}
            onSelect={(row) => {
              row.onClick?.();
              props.onClose();
            }}
          />
        )}
      </For>
    </>
  );
}

function FloatingMenuNotice(props: { notice: string }): JSX.Element {
  return (
    <p
      class="text textCaption text-text-secondary mt-2 px-4 py-3 rounded-card border border-border bg-surface-overlay shadow-float"
      data-component="FloatingMenuNotice"
    >
      {props.notice}
    </p>
  );
}

function FloatingMenuPanel(props: {
  position: FloatingMenuPosition;
  width: number;
  content: FloatingMenuContent;
  label: string | undefined;
  notice: string | undefined;
  active: boolean;
  onClose: () => void;
}): JSX.Element {
  let hostEl: HTMLElement | undefined;
  useMenuFocus(
    () => hostEl,
    () => props.active,
    () => props.onClose()
  );

  return (
    <div
      class="box absolute z-1"
      style={{
        top: `${props.position.top}px`,
        left: `${props.position.left}px`,
        width: `${props.width}px`,
      }}
      {...dataAttrs({ component: 'FloatingMenuPanel' })}
    >
      <OnColorReset>
        <Popover
          defaultOpen
          modal={false}
          dismissible={false}
          onOpenChange={(open) => {
            if (!open && props.active) props.onClose();
          }}
        >
          <PopoverContent
            inline
            initialFocus="none"
            render={(attrs) => <div {...attrs} role="menu" />}
            finalFocus="none"
            class="box surfaceEnter rounded-card border border-border py-2 bg-surface-overlay shadow-float"
            ref={(el) => {
              hostEl = el;
            }}
            aria-label={props.label}
            tabindex={-1}
            onKeyDown={(ev) => onMenuKeyDown(ev.currentTarget, ev)}
          >
            <FloatingMenuRows content={props.content} onClose={props.onClose} />
          </PopoverContent>
        </Popover>
        <Show when={props.notice}>
          {(notice) => <FloatingMenuNotice notice={notice()} />}
        </Show>
      </OnColorReset>
    </div>
  );
}

function FloatingMenuLayer(props: {
  presence: ReturnType<typeof createPresence>;
  position: FloatingMenuPosition;
  width: number;
  content: FloatingMenuContent;
  label: string | undefined;
  notice: string | undefined;
  active: boolean;
  dataSet: ComponentDataSet | undefined;
  onClose: () => void;
}): JSX.Element {
  return (
    <div
      class="box absolute inset-0 flex-1"
      {...dataAttrs({ component: 'FloatingMenu', ...props.dataSet })}
      ref={props.presence.ref}
      data-ending-style={endingStyleAttr(props.presence.ending())}
      inert={props.presence.ending()}
    >
      <div
        class="box absolute inset-0 bg-transparent"
        data-component="FloatingMenuBackdrop"
        aria-hidden="true"
        onClick={() => props.onClose()}
      />
      <FloatingMenuPanel
        position={props.position}
        width={props.width}
        content={props.content}
        label={props.label}
        notice={props.notice}
        active={props.active}
        onClose={props.onClose}
      />
    </div>
  );
}

/**
 * `FloatingMenu` -- anchored popover panel (surface-stack layer + an
 * invisible outside-click layer).
 *
 * Floats above the content without dimming it: the `surface-overlay` fill,
 * one hairline, the card radius (12) and the one `shadow-float`. It fades in
 * and settles 4px over 150ms (`.surfaceEnter`) and fades back out on close,
 * held at its last spot by {@link createPresence}; reduced motion shows and
 * hides it at once.
 *
 * Content is prop-driven via {@link FloatingMenuContent}. The anchor is a
 * window-space rect (or the trigger element, measured on open) converted to
 * surface-host coordinates with {@link windowRectToHostLocal}. Placement is
 * a static prop (default `bottom-end`); the panel clamps to edges and does
 * not auto-flip.
 *
 * Accessibility: `role="menu"` with `role="menuitem"` rows, focus moves to
 * the first item on open and returns to the trigger on close, arrow keys /
 * Home / End rove between enabled items, Escape (topmost surface only),
 * outside click, and item selection all close the menu.
 */
type ViewportSize = { readonly width: number; readonly height: number };

function useAnchorLayoutEpoch(
  openAnchor: () => Element | undefined
): () => number {
  const [layoutEpoch, setLayoutEpoch] = createSignal(0);
  createEffect(openAnchor, (anchor) => {
    if (anchor === undefined) return undefined;
    const bump = (): void => {
      setLayoutEpoch((n) => n + 1);
    };
    anchor.addEventListener(ELEMENT_LAYOUT_EVENT, bump);
    return () => anchor.removeEventListener(ELEMENT_LAYOUT_EVENT, bump);
  });
  return layoutEpoch;
}

function floatingMenuPosition(args: {
  anchor: LayoutRect;
  content: FloatingMenuContent;
  width: number;
  insets: FloatingMenuInsets | undefined;
  placement: FloatingMenuPlacement | undefined;
  host: ViewportSize;
  screen: () => ViewportSize;
}): FloatingMenuPosition {
  const { host } = args;
  return computeFloatingMenuPosition({
    anchor: args.anchor,
    menuHeight: estimateFloatingMenuHeight(args.content),
    menuWidth: args.width,
    insets: args.insets ?? NO_INSETS,
    placement: args.placement ?? 'bottom-end',
    viewport: {
      width: host.width > 0 ? host.width : args.screen().width,
      height: host.height > 0 ? host.height : args.screen().height,
    },
  });
}

export function FloatingMenu(props: FloatingMenuProps): JSX.Element {
  const generatedId = createUniqueId();
  const surfaceId = (): string => props.stackId ?? `menu-${generatedId}`;
  const isTop = useIsTopSurface(surfaceId);
  const hostFrame = useSurfaceStackHostFrame();
  const layout = useThemeLayout();
  const openAnchor = (): Element | undefined => {
    const anchor = props.anchor;
    return props.open && anchor instanceof Element ? anchor : undefined;
  };
  const layoutEpoch = useAnchorLayoutEpoch(openAnchor);
  const localAnchor = createMemo((): LayoutRect | null => {
    layoutEpoch();
    if (!props.open) return null;
    const rect = resolveAnchorRect(props.anchor);
    return rect === null ? null : windowRectToHostLocal(rect, hostFrame());
  });
  const heldAnchor = createMemo(
    (prev: LayoutRect | null | undefined): LayoutRect | null =>
      localAnchor() ?? prev ?? null
  );
  const presence = createPresence(() => localAnchor() !== null);
  const shownAnchor = (): LayoutRect | null =>
    presence.mounted() ? heldAnchor() : null;
  const width = (): number => props.width ?? FLOATING_MENU_DEFAULT_WIDTH;
  const position = (anchor: LayoutRect): FloatingMenuPosition =>
    floatingMenuPosition({
      anchor,
      content: props.content,
      width: width(),
      insets: props.insets,
      placement: props.placement,
      host: hostFrame(),
      screen: () => layout.layout(),
    });
  return (
    <Show when={shownAnchor()}>
      {(anchor) => (
        <SurfaceStackSlot id={surfaceId()} visible>
          <FloatingMenuLayer
            presence={presence}
            position={position(anchor())}
            width={width()}
            content={props.content}
            label={props.label}
            notice={props.notice}
            active={isTop() && !presence.ending()}
            dataSet={props.dataSet}
            onClose={props.onClose}
          />
        </SurfaceStackSlot>
      )}
    </Show>
  );
}
