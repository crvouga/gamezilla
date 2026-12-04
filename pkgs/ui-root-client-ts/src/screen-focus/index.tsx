import { sequentialFocusOrder } from '@pkgs/a11y-shared-ts/focus';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  useContext,
} from 'solid-js';

/**
 * Whether the enclosing screen pane is currently visible/active (true by
 * default; false for background keep-alive tabs so they do not claim focus
 * or publish chrome while hidden).
 */
export const ScreenActiveContext = createContext<Accessor<boolean>>(() => true);

export function useScreenActive(): Accessor<boolean> {
  return useContext(ScreenActiveContext);
}

export type KeepAlivePaneProps = {
  readonly active: Accessor<boolean>;
  readonly paneId: string;
  readonly children: JSX.Element;
};

/**
 * Keeps a top-level screen mounted in the DOM when inactive so switching back
 * is a single visibility toggle without tearing down DOM or subscriptions.
 */
export function KeepAlivePane(props: KeepAlivePaneProps): JSX.Element {
  const isActive = createMemo(() => props.active());
  return (
    <div
      class="box flex-1 min-h-0"
      style={{
        display: isActive() ? 'flex' : 'none',
        contain: 'layout style',
      }}
      hidden={!isActive()}
      inert={!isActive()}
      aria-hidden={isActive() ? undefined : 'true'}
      data-tab-pane={props.paneId}
      data-tab-active={isActive() ? 'true' : 'false'}
    >
      <ScreenActiveContext value={isActive}>
        {props.children}
      </ScreenActiveContext>
    </div>
  );
}

type LiveScreen = { readonly root: HTMLElement; readonly id: () => string };

type ScreenFocusMemory = {
  readonly places: Map<string, number>;
  readonly live: LiveScreen[];
  pending: boolean;
};

const ScreenFocusContext = createContext<ScreenFocusMemory | null>(null);

/**
 * Where the keyboard goes when one screen replaces another (WCAG 2.4.3 Focus
 * Order). When a navigation takes away the element the keyboard was on, the
 * keyboard would drop to the start of the page; instead the screen that
 * replaced it takes the keyboard — back on the control the person left it
 * from when they return to a screen, else on the screen's title. The first
 * screen of the app, and a screen shown while the keyboard stays put (a tab
 * switch leaves it on the tab), leave the keyboard alone.
 *
 * {@link ScreenFocusProvider} (mounted by `AppFrame`) holds what each screen
 * remembers; without it `ScreenBase` manages no focus.
 */
export function ScreenFocusProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const memory: ScreenFocusMemory = {
    places: new Map(),
    live: [],
    pending: false,
  };
  return (
    <ScreenFocusContext value={memory}>{props.children}</ScreenFocusContext>
  );
}

function keyboardLost(document: Document): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || !active.isConnected;
}

function titleOf(root: HTMLElement): HTMLElement {
  const titleId = root.getAttribute('aria-labelledby');
  const title =
    root.querySelector<HTMLElement>('h1') ??
    (titleId === null ? null : root.ownerDocument.getElementById(titleId)) ??
    root;
  if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
  title.classList.add('screenFocusTarget');
  return title;
}

function focusableElement(
  element: Element | undefined
): HTMLElement | SVGElement | undefined {
  if (element instanceof HTMLElement || element instanceof SVGElement)
    return element;
  return undefined;
}

function handOver(memory: ScreenFocusMemory): void {
  if (!memory.pending) return;
  const screen = memory.live.findLast((live) => live.root.isConnected);
  if (screen === undefined) return;
  memory.pending = false;
  if (!keyboardLost(screen.root.ownerDocument)) return;
  const index = memory.places.get(screen.id());
  const place =
    index === undefined ? undefined : sequentialFocusOrder(screen.root)[index];
  const target = focusableElement(place) ?? titleOf(screen.root);
  target.focus({ preventScroll: true });
}

type Tracked = {
  last: number | undefined;
  holding: boolean;
};

function trackKeyboard(root: HTMLElement, tracked: Tracked): () => void {
  const onFocusIn = (event: FocusEvent): void => {
    tracked.holding = true;
    const index =
      event.target instanceof Element
        ? sequentialFocusOrder(root).indexOf(event.target)
        : -1;
    if (index >= 0) tracked.last = index;
  };
  const onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (next instanceof Node && !root.contains(next)) tracked.holding = false;
  };
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  return () => {
    root.removeEventListener('focusin', onFocusIn);
    root.removeEventListener('focusout', onFocusOut);
  };
}

export function useScreenFocus(
  root: () => HTMLElement | undefined,
  screenId: () => string
): void {
  const memory = useContext(ScreenFocusContext);
  if (memory === null) return;
  const active = useScreenActive();
  createEffect(
    () => ({ isActive: active(), element: root() }),
    ({ isActive, element }) => {
      if (!isActive || element === undefined) return undefined;
      const tracked: Tracked = { last: undefined, holding: false };
      const detach = trackKeyboard(element, tracked);
      const screen: LiveScreen = { root: element, id: screenId };
      memory.live.push(screen);
      queueMicrotask(() => handOver(memory));
      return () => {
        detach();
        const index = memory.live.indexOf(screen);
        if (index >= 0) memory.live.splice(index, 1);
        if (tracked.last === undefined) memory.places.delete(screenId());
        else memory.places.set(screenId(), tracked.last);
        const inApp = !keyboardLost(element.ownerDocument);
        if (!tracked.holding && !inApp) return;
        memory.pending = true;
        queueMicrotask(() => handOver(memory));
      };
    }
  );
}
