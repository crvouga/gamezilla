import type { ScrollDirection } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { RenderedApp } from '@pkgs/ui-testing-root-shared-ts/render-adapter';
import { userEventKeyFromDom } from '@pkgs/ui-testing-solid-dom-shared-ts/dom-keys';
import type { SerializeDomHtmlOptions } from '@pkgs/ui-testing-solid-dom-shared-ts/serialize-dom-html';
import { serializeDomHtml } from '@pkgs/ui-testing-solid-dom-shared-ts/serialize-dom-html';
import userEvent from '@testing-library/user-event';
import {
  assertPointerActionable,
  assertTapActionable,
  nextTabbableElement,
} from './dom-actionability';
import { ancestorChain } from './dom-bounds';
import { fireDrag, fireTapAt } from './dom-gestures';
import type { LayoutProvider } from './dom-layout';
import { ensureElementLayout, synthesizeLayout } from './dom-layout';
import {
  ACTOR_ATTR,
  asElement,
  elementTestIdPath,
  queryActorTestId,
  queryActorTestIdPath,
  queryWithinTestId,
} from './dom-query';
import { fieldOf, isTextField, readDomText } from './dom-text';
import { isDomVisible } from './dom-visibility';
import { createHtmlSnapshotCache } from './html-snapshot-cache';
import { createLayoutSynchronizer } from './layout-synchronizer';
import { dispatchSettled, settle } from './settle';
export type UserEvent = ReturnType<typeof userEvent.setup>;

export type SolidDomAppScope = {
  readonly document: Document;
  readonly container: () => HTMLElement | null;
  readonly activate?: (() => void | Promise<void>) | undefined;
  readonly unmount: () => void;
  readonly layoutProvider?: LayoutProvider | undefined;
  readonly user?: UserEvent | undefined;
};

export function createDomUser(document: Document): UserEvent {
  return userEvent.setup({ document, delay: null });
}

function findTextField(
  element: Element
): HTMLInputElement | HTMLTextAreaElement {
  const own = fieldOf(element);
  if (own !== null) return own;
  const nested = element.querySelector('input, textarea');
  if (nested !== null && isTextField(nested)) return nested;
  throw new Error('solid-dom: no <input> / <textarea> under matched element');
}

const SCROLL_HOST_COMPONENT = /(Scroll|ScrollView|VirtualList)$/;

function isScroller(element: Element): boolean {
  const component = element.getAttribute('data-component');
  if (component !== null && SCROLL_HOST_COMPONENT.test(component)) return true;
  if (!(element instanceof HTMLElement)) return false;
  const { overflow, overflowX, overflowY } = element.style;
  return [overflow, overflowX, overflowY].some(
    (value) => value === 'auto' || value === 'scroll'
  );
}

function findScroller(element: Element): Element {
  if (isScroller(element)) return element;
  for (const candidate of element.querySelectorAll('*')) {
    if (isScroller(candidate)) return candidate;
  }
  return ancestorChain(element).find(isScroller) ?? element;
}

function scrollBy(
  element: Element,
  direction: ScrollDirection,
  amount: number
) {
  const target = findScroller(element);
  if (direction === 'down' || direction === 'up') {
    const delta = direction === 'down' ? amount : -amount;
    target.scrollTop = Math.max(0, target.scrollTop + delta);
  } else {
    const delta = direction === 'right' ? amount : -amount;
    target.scrollLeft = Math.max(0, target.scrollLeft + delta);
  }
  dispatchSettled(target, new Event('scroll', { bubbles: false }));
}

export function collectActorNodes(
  document: Document,
  container: HTMLElement
): readonly Element[] {
  const out: Element[] = [container];
  for (const child of document.body.children) {
    if (child === container || child.contains(container)) continue;
    if (child.hasAttribute(ACTOR_ATTR)) continue;
    if (child.querySelector(`[${ACTOR_ATTR}]`) !== null) continue;
    out.push(child);
  }
  return out;
}

export function snapshotActorHtml(
  document: Document,
  container: HTMLElement | null,
  options?: SerializeDomHtmlOptions
): string | undefined {
  if (container === null) return undefined;
  return serializeDomHtml(collectActorNodes(document, container), options);
}

export type SolidDomRenderedApp = RenderedApp & {
  activate(): Promise<void>;
  snapshotHtml(options?: SerializeDomHtmlOptions): string | undefined;
};

function focusInto(element: Element): void {
  if (element.contains(element.ownerDocument.activeElement)) return;
  const focusable = fieldOf(element) ?? element;
  if (focusable instanceof HTMLElement) focusable.focus();
  settle();
}

function writeFieldText(
  field: HTMLInputElement | HTMLTextAreaElement,
  text: string
): void {
  const prototype =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (set === undefined) {
    field.value = text;
  } else {
    set.call(field, text);
  }
  dispatchSettled(field, new Event('input', { bubbles: true }));
}

function inputField(element: Element, text: string): void {
  const field = findTextField(element);
  focusInto(field);
  writeFieldText(
    field,
    field.type === 'range' ? text : `${field.value}${text}`
  );
}

function actorRoots(
  document: Document,
  container: HTMLElement | null
): readonly ParentNode[] {
  return container === null
    ? [document.body]
    : collectActorNodes(document, container);
}

function isMacPlatform(document: Document): boolean {
  const platform = document.defaultView?.navigator.platform ?? '';
  return /Mac|iPhone|iPod|iPad/i.test(platform);
}

function domKeyEventInit(
  document: Document,
  domKey: string
): KeyboardEventInit {
  if (domKey === 'Control+k') {
    const primaryMeta = isMacPlatform(document);
    return {
      key: 'k',
      ctrlKey: !primaryMeta,
      metaKey: primaryMeta,
      bubbles: true,
      cancelable: true,
    };
  }
  if (domKey === 'Shift+Tab') {
    return {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    };
  }
  return {
    key: domKey,
    bubbles: true,
    cancelable: true,
  };
}

function pressTabKey(scope: SolidDomAppScope, reverse: boolean): void {
  const doc = scope.document;
  const active = doc.activeElement ?? doc.body;
  const init: KeyboardEventInit = {
    key: 'Tab',
    shiftKey: reverse,
    bubbles: true,
    cancelable: true,
  };
  const keydown = new KeyboardEvent('keydown', init);
  active.dispatchEvent(keydown);
  if (!keydown.defaultPrevented) {
    const next = nextTabbableElement(
      actorRoots(doc, scope.container()),
      doc.activeElement,
      reverse ? 'backward' : 'forward'
    );
    if (next !== null) next.focus();
  }
  const after = doc.activeElement ?? doc.body;
  after.dispatchEvent(new KeyboardEvent('keyup', init));
}

function keyboardInput(
  scope: SolidDomAppScope,
  user: UserEvent
): RenderedApp['pressKey'] {
  return async (domKey, target, phase) => {
    const doc = scope.document;
    if (target !== undefined) focusInto(asElement(target));
    if (phase) {
      const recipient = doc.activeElement ?? doc.body;
      recipient.dispatchEvent(
        new KeyboardEvent(phase, domKeyEventInit(doc, domKey))
      );
      settle();
      return;
    }
    if (domKey === 'Tab' || domKey === 'Shift+Tab') {
      pressTabKey(scope, domKey === 'Shift+Tab');
      settle();
      return;
    }
    if (domKey === 'Control+k' && isMacPlatform(doc)) {
      await user.keyboard('{Meta>}k{/Meta}');
      settle();
      return;
    }
    await user.keyboard(userEventKeyFromDom(domKey));
    settle();
  };
}

function createGestureMethods(
  scope: SolidDomAppScope,
  user: UserEvent,
  provider: LayoutProvider,
  syncLayout: () => void
): Pick<RenderedApp, 'tap' | 'tapAt' | 'drag' | 'layout'> {
  return {
    tap: async (element) => {
      const resolved = asElement(element);
      const path = elementTestIdPath(resolved, scope.container());
      syncLayout();
      const live =
        queryActorTestIdPath(scope.document, scope.container(), path) ??
        resolved;
      const node = asElement(live);
      const box = ensureElementLayout(node, provider);
      assertTapActionable(node, actorRoots(scope.document, scope.container()));
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;
      await user.pointer({
        keys: '[MouseLeft]',
        target: node,
        coords: { x: centerX, y: centerY },
      });
      settle();
      syncLayout();
    },
    tapAt: (element, position, options) => {
      const node = asElement(element);
      syncLayout();
      assertPointerActionable(
        node,
        actorRoots(scope.document, scope.container())
      );
      fireTapAt(node, position, provider, options);
      syncLayout();
      return Promise.resolve();
    },
    drag: (element, from, to, options) => {
      const node = asElement(element);
      syncLayout();
      assertPointerActionable(
        node,
        actorRoots(scope.document, scope.container())
      );
      fireDrag(node, { from, to }, provider, options);
      syncLayout();
      return Promise.resolve();
    },
    layout: (element) => {
      syncLayout();
      return Promise.resolve(ensureElementLayout(asElement(element), provider));
    },
  };
}

function createEntryMethods(
  scope: SolidDomAppScope,
  user: UserEvent
): Pick<RenderedApp, 'typeText' | 'clearText' | 'pressKey' | 'scroll'> {
  return {
    typeText: (element, text) => {
      inputField(asElement(element), text);
      return Promise.resolve();
    },
    clearText: (element) => {
      const field = findTextField(asElement(element));
      focusInto(field);
      writeFieldText(field, '');
      return Promise.resolve();
    },
    pressKey: keyboardInput(scope, user),
    scroll: (element, direction, amount) => {
      scrollBy(asElement(element), direction, amount);
      return Promise.resolve();
    },
  };
}

export function createSolidDomRenderedApp(
  scope: SolidDomAppScope
): SolidDomRenderedApp {
  const user = scope.user ?? createDomUser(scope.document);
  const provider = scope.layoutProvider ?? synthesizeLayout;
  const layout = createLayoutSynchronizer(scope.container);
  const syncLayout = layout.sync;
  const htmlCache = createHtmlSnapshotCache(scope.document, (options) =>
    snapshotActorHtml(scope.document, scope.container(), options)
  );
  const queryTestId = (testId: string): Element | null => {
    settle();
    syncLayout();
    settle();
    return queryActorTestId(scope.document, scope.container(), testId);
  };
  return {
    query: queryTestId,
    queryWithin: (parent, testId) =>
      queryWithinTestId(asElement(parent), testId),
    isVisible: (element) => isDomVisible(asElement(element)),
    getText: (element) => readDomText(asElement(element)),
    getAttribute: (element, name) => asElement(element).getAttribute(name),
    ...createGestureMethods(scope, user, provider, syncLayout),
    ...createEntryMethods(scope, user),
    unmount: () => {
      layout.close();
      htmlCache.close();
      scope.unmount();
    },
    snapshotHtml: (options) => {
      settle();
      syncLayout();
      if (scope.container() === null) return undefined;
      return htmlCache.snapshot(options);
    },
    activate: async () => {
      await scope.activate?.();
    },
  };
}
