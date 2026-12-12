import { ancestorsOf } from './dom-access';

type Displayed = {
  readonly display: string | undefined;
  readonly visibility: string | undefined;
};

function read(element: Element): Displayed {
  const view = element.ownerDocument.defaultView;
  if (view === null) return { display: undefined, visibility: undefined };
  try {
    const style = view.getComputedStyle(element);
    return { display: style.display, visibility: style.visibility };
  } catch {
    return { display: undefined, visibility: undefined };
  }
}

function createStyleReads() {
  const walks: WeakMap<Element, Displayed>[] = [];
  return {
    once<Result>(walk: () => Result): Result {
      walks.push(walks.at(-1) ?? new WeakMap());
      try {
        return walk();
      } finally {
        walks.pop();
      }
    },
    of(element: Element): Displayed {
      const known = walks.at(-1)?.get(element);
      if (known !== undefined) return known;
      const displayed = read(element);
      walks.at(-1)?.set(element, displayed);
      return displayed;
    },
  };
}

const styles = createStyleReads();

export function withStableStyles<Result>(walk: () => Result): Result {
  return styles.once(walk);
}

function hasInlineStyle(
  element: Element
): element is Element & ElementCSSInlineStyle {
  return (
    'style' in element &&
    typeof element.style === 'object' &&
    element.style !== null
  );
}

function inlineStyle(element: Element): CSSStyleDeclaration | null {
  return hasInlineStyle(element) ? element.style : null;
}

const NEVER_RENDERED = new Set([
  'datalist',
  'head',
  'noscript',
  'script',
  'style',
  'template',
  'title',
]);

function neverRendered(element: Element): boolean {
  const tag = element.localName.toLowerCase();
  if (NEVER_RENDERED.has(tag)) return true;
  return tag === 'input' && element.getAttribute('type') === 'hidden';
}

function displayNone(element: Element): boolean {
  if (element.hasAttribute('hidden') || neverRendered(element)) return true;
  if (inlineStyle(element)?.display === 'none') return true;
  return styles.of(element).display === 'none';
}

function visibilityHidden(element: Element): boolean {
  const own = inlineStyle(element)?.visibility;
  if (own === 'hidden' || own === 'collapse') return true;
  if (own === 'visible') return false;
  const style = styles.of(element).visibility;
  return style === 'hidden' || style === 'collapse';
}

function selfAndAncestors(element: Element): Element[] {
  return [element, ...ancestorsOf(element)];
}

export function isRendered(element: Element): boolean {
  if (!element.isConnected) return false;
  const chain = selfAndAncestors(element);
  for (const node of chain) {
    if (displayNone(node)) return false;
  }
  for (const node of chain) {
    const own = inlineStyle(node)?.visibility;
    if (own === 'visible') return true;
    if (visibilityHidden(node)) return false;
  }
  return true;
}

export function isInert(element: Element): boolean {
  return element.closest('[inert]') !== null;
}

export function isAriaHidden(element: Element): boolean {
  for (const node of selfAndAncestors(element)) {
    if (node.getAttribute('aria-hidden') === 'true') return true;
  }
  return false;
}

export function isHiddenFromAt(element: Element): boolean {
  return !isRendered(element) || isInert(element) || isAriaHidden(element);
}
