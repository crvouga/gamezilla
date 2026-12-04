import type { BugReportSubject } from '@pkgs/feedback-shared-ts/types';
import type {
  ContextMenuGroup,
  ContextMenuPoint,
} from '@pkgs/ui-root-client-ts/context-menu';
import { contextMenuGroups } from './context-menu-items';
import { describeSubject, readMenuTarget } from './context-menu-target';
import type { BrowserPort } from './ports';

export type ContextMenuState = {
  readonly open: boolean;
  readonly at: ContextMenuPoint | null;
  readonly groups: readonly ContextMenuGroup[];
  readonly notice?: string | undefined;
};

export type ContextMenuControl = {
  state(): ContextMenuState;
  subscribe(listener: () => void): () => void;
  close(): void;
  dispose(): void;
};

const CLOSED: ContextMenuState = { open: false, at: null, groups: [] };

type MenuStore = {
  readonly state: () => ContextMenuState;
  readonly set: (next: ContextMenuState) => void;
  readonly close: () => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly clear: () => void;
};

function createMenuStore(): MenuStore {
  const listeners = new Set<() => void>();
  let current = CLOSED;
  const set = (next: ContextMenuState): void => {
    current = next;
    for (const listener of listeners) listener();
  };
  return {
    state: () => current,
    set,
    close: () => {
      if (current.open) set({ ...current, open: false, notice: undefined });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clear: () => listeners.clear(),
  };
}

type MenuSession = {
  lastPointer: string | null;
  keyboardOpened: boolean;
};

type MenuHost = {
  readonly document: Document;
  readonly browser: BrowserPort;
  readonly onReport: (subject: BugReportSubject) => void;
  readonly menu: MenuStore;
  readonly session: MenuSession;
};

type Binding = readonly [EventTarget | null, string, EventListener, boolean];

function pointerTypeOf(event: Event): string | null {
  const type: unknown = 'pointerType' in event ? event.pointerType : undefined;
  return typeof type === 'string' && type !== '' ? type : null;
}

function asksForMenu(event: KeyboardEvent): boolean {
  return event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
}

function underFocus(element: Element): ContextMenuPoint {
  const box = element.getBoundingClientRect();
  const view = element.ownerDocument.defaultView;
  const height = view?.innerHeight ?? box.bottom;
  return {
    x: Math.max(0, box.left),
    y: Math.min(Math.max(0, box.bottom), height),
  };
}

function showMenu(
  host: MenuHost,
  element: Element,
  at: ContextMenuPoint,
  pointer: ContextMenuPoint | null
): boolean {
  const target = readMenuTarget(element);
  if (!target) return false;
  const subject = describeSubject(target, pointer);
  const groups = contextMenuGroups(target, {
    browser: host.browser,
    report: () => host.onReport(subject),
    refused: (notice) => host.menu.set({ open: true, at, groups, notice }),
  });
  host.menu.set({ open: true, at, groups });
  return true;
}

function openFromMouse(host: MenuHost, event: MouseEvent): void {
  if (event.shiftKey) return;
  if ((pointerTypeOf(event) ?? host.session.lastPointer) !== 'mouse') return;
  if (!(event.target instanceof Element)) return;
  const at = { x: event.clientX, y: event.clientY };
  if (showMenu(host, event.target, at, at)) event.preventDefault();
}

function onContextMenu(host: MenuHost, event: Event): void {
  const { menu, session } = host;
  if (session.keyboardOpened) {
    session.keyboardOpened = false;
    if (menu.state().open) event.preventDefault();
    return;
  }
  if (event.defaultPrevented) return;
  if (menu.state().open) {
    menu.close();
    return;
  }
  if (event instanceof MouseEvent) openFromMouse(host, event);
}

function onKeyDown(host: MenuHost, event: Event): void {
  if (!(event instanceof KeyboardEvent)) return;
  if (event.defaultPrevented || !asksForMenu(event) || host.menu.state().open)
    return;
  const focused = host.document.activeElement ?? host.document.body;
  if (!showMenu(host, focused, underFocus(focused), null)) return;
  event.preventDefault();
  host.session.keyboardOpened = true;
}

function bindingsFor(host: MenuHost): Binding[] {
  const { document, menu, session } = host;
  const view = document.defaultView;
  return [
    [
      document,
      'pointerdown',
      (event) => {
        session.lastPointer = pointerTypeOf(event);
        session.keyboardOpened = false;
      },
      true,
    ],
    [document, 'contextmenu', (event) => onContextMenu(host, event), false],
    [document, 'keydown', (event) => onKeyDown(host, event), false],
    [document, 'scroll', menu.close, true],
    [view, 'resize', menu.close, false],
    [view, 'blur', menu.close, false],
  ];
}

export function installContextMenu(options: {
  readonly document: Document;
  readonly browser: BrowserPort;
  readonly onReport: (subject: BugReportSubject) => void;
}): ContextMenuControl {
  const menu = createMenuStore();
  const host: MenuHost = {
    document: options.document,
    browser: options.browser,
    onReport: options.onReport,
    menu,
    session: { lastPointer: null, keyboardOpened: false },
  };
  const bindings = bindingsFor(host);
  for (const [target, type, listener, capture] of bindings)
    target?.addEventListener(type, listener, capture);
  return {
    state: menu.state,
    subscribe: menu.subscribe,
    close: menu.close,
    dispose(): void {
      for (const [target, type, listener, capture] of bindings)
        target?.removeEventListener(type, listener, capture);
      menu.clear();
    },
  };
}
