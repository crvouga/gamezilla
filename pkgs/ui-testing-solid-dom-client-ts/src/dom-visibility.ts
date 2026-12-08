import { ancestorChain, drainBounded } from './dom-bounds';

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DETAILS',
  'DIALOG',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HGROUP',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

function styleTransparent(
  style: CSSStyleDeclaration | null | undefined
): boolean {
  if (style === null || style === undefined) return false;
  return style.opacity === '0';
}

function computedStyleOf(element: Element): CSSStyleDeclaration | null {
  const view = element.ownerDocument.defaultView;
  if (view === null) return null;
  try {
    return view.getComputedStyle(element);
  } catch {
    return null;
  }
}

function elementTransparent(element: Element): boolean {
  if (element instanceof HTMLElement && styleTransparent(element.style)) {
    return true;
  }
  return styleTransparent(computedStyleOf(element));
}

function elementHides(element: Element): boolean {
  if (element.hasAttribute('hidden')) return true;
  if (element.hasAttribute('inert')) return true;
  if (element.getAttribute('aria-hidden') === 'true') return true;
  if (element instanceof HTMLElement && element.style.display === 'none') {
    return true;
  }
  const computed = computedStyleOf(element);
  if (computed?.display === 'none') return true;
  return elementVisibilityHidden(element);
}

function isOpaqueNodeVisible(element: Element): boolean {
  if (!element.isConnected) return false;
  const chain = ancestorChain(element);
  if (chain.slice(1).some(ancestorHides)) return false;
  if (elementHides(element)) return false;
  if (hasInheritedVisibilityHidden(chain)) return false;
  return !elementTransparent(element);
}

function isTransparentChoiceInput(element: Element): boolean {
  if (!(element instanceof HTMLInputElement)) return false;
  if (element.type !== 'radio' && element.type !== 'checkbox') return false;
  return Array.from(element.labels ?? []).some((label) =>
    isOpaqueNodeVisible(label)
  );
}

function isInlineElement(element: Element): boolean {
  const inlineDisplay =
    element instanceof HTMLElement ? element.style.display : '';
  const display = inlineDisplay || (computedStyleOf(element)?.display ?? '');
  if (display !== '') {
    return display.startsWith('inline') || display === 'contents';
  }
  return !BLOCK_TAGS.has(element.tagName);
}

function ancestorHides(element: Element): boolean {
  if (element.hasAttribute('hidden')) return true;
  if (element.hasAttribute('inert')) return true;
  if (element.getAttribute('aria-hidden') === 'true') return true;
  if (
    element instanceof HTMLElement &&
    (element.style.display === 'none' || styleTransparent(element.style))
  ) {
    return true;
  }
  const computed = computedStyleOf(element);
  return computed?.display === 'none' || styleTransparent(computed);
}

function elementVisibilityHidden(element: Element): boolean {
  if (element instanceof HTMLElement) {
    if (element.style.visibility === 'visible') return false;
    if (
      element.style.visibility === 'hidden' ||
      element.style.visibility === 'collapse'
    ) {
      return true;
    }
  }
  const computed = computedStyleOf(element);
  return (
    computed?.visibility === 'hidden' || computed?.visibility === 'collapse'
  );
}

function hasInheritedVisibilityHidden(chain: readonly Element[]): boolean {
  for (const node of chain) {
    if (node instanceof HTMLElement) {
      if (node.style.visibility === 'visible') return false;
      if (
        node.style.visibility === 'hidden' ||
        node.style.visibility === 'collapse'
      ) {
        return true;
      }
    }
    const computed = computedStyleOf(node);
    if (
      computed?.visibility === 'hidden' ||
      computed?.visibility === 'collapse'
    ) {
      return true;
    }
  }
  return false;
}

export function isDomVisible(element: Element): boolean {
  if (!element.isConnected) return false;
  const chain = ancestorChain(element);
  if (chain.slice(1).some(ancestorHides)) return false;
  if (elementHides(element)) return false;
  if (hasInheritedVisibilityHidden(chain)) return false;
  if (!elementTransparent(element)) return true;
  return isTransparentChoiceInput(element);
}

export function collectVisibleText(element: Element): string {
  let out = '';
  drainBounded<Node | ' '>([...element.childNodes], (node) => {
    if (node === ' ') {
      out += ' ';
      return [];
    }
    if (node.nodeType === node.TEXT_NODE) {
      out += node.textContent ?? '';
      return [];
    }
    if (!(node instanceof Element) || elementHides(node)) return [];
    if (node.tagName === 'BR') {
      out += ' ';
      return [];
    }
    if (isInlineElement(node)) return [...node.childNodes];
    return [' ', ...node.childNodes, ' '];
  });
  return out;
}
