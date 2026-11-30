function computed(element: Element): CSSStyleDeclaration | null {
  const view = element.ownerDocument.defaultView;
  if (view === null) return null;
  try {
    return view.getComputedStyle(element);
  } catch {
    return null;
  }
}

function inlineStyle(element: Element): CSSStyleDeclaration | null {
  const style = (element as Partial<ElementCSSInlineStyle>).style;
  return style ?? null;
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
  return computed(element)?.display === 'none';
}

function visibilityHidden(element: Element): boolean {
  const own = inlineStyle(element)?.visibility;
  if (own === 'hidden' || own === 'collapse') return true;
  if (own === 'visible') return false;
  const style = computed(element)?.visibility;
  return style === 'hidden' || style === 'collapse';
}

function* selfAndAncestors(element: Element): Generator<Element> {
  let current: Element | null = element;
  while (current !== null) {
    yield current;
    current = current.parentElement;
  }
}

export function isRendered(element: Element): boolean {
  if (!element.isConnected) return false;
  for (const node of selfAndAncestors(element)) {
    if (displayNone(node)) return false;
  }
  for (const node of selfAndAncestors(element)) {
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
