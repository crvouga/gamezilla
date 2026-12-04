import type { ScrollDirection } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { RenderedApp } from '@pkgs/ui-testing-root-shared-ts/render-adapter';
import { userEventKeyFromDom } from '@pkgs/ui-testing-solid-dom-shared-ts/dom-keys';
import type { SerializeDomHtmlOptions } from '@pkgs/ui-testing-solid-dom-shared-ts/serialize-dom-html';
import { serializeDomHtml } from '@pkgs/ui-testing-solid-dom-shared-ts/serialize-dom-html';
import userEvent from '@testing-library/user-event';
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

function keyboardInput(
  document: Document,
  user: UserEvent
): RenderedApp['pressKey'] {
  return async (domKey, target, phase) => {
    if (target !== undefined) focusInto(asElement(target));
    if (phase) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent(phase, {
          key: domKey === 'Control+k' ? 'k' : domKey,
          ctrlKey: domKey === 'Control+k',
          bubbles: true,
          cancelable: true,
        })
      );
    } else {
      await user.keyboard(userEventKeyFromDom(domKey));
    }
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
      ensureElementLayout(node, provider);
      if (node.getAttribute('role') === 'option' && node instanceof HTMLElement)
        node.click();
      else await user.click(node);
      settle();
      syncLayout();
    },
    tapAt: (element, position, options) => {
      syncLayout();
      fireTapAt(asElement(element), position, provider, options);
      return Promise.resolve();
    },
    drag: (element, from, to, options) => {
      syncLayout();
      fireDrag(asElement(element), { from, to }, provider, options);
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
    pressKey: keyboardInput(scope.document, user),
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
