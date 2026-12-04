import { ancestorChain, drainBounded } from './dom-bounds';

function styleHides(style: CSSStyleDeclaration | null | undefined): boolean {
  if (style === null || style === undefined) return false;
  return style.display === 'none' || style.visibility === 'hidden';
}

function computedStyleHides(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  if (view === null) return false;
  try {
    return styleHides(view.getComputedStyle(element));
  } catch {
    return false;
  }
}

function elementHides(element: Element): boolean {
  if (element.hasAttribute('hidden')) return true;
  if (element.hasAttribute('inert')) return true;
  if (element.getAttribute('aria-hidden') === 'true') return true;
  if (element instanceof HTMLElement && styleHides(element.style)) return true;
  return computedStyleHides(element);
}

export function isDomVisible(element: Element): boolean {
  if (!element.isConnected) return false;
  return ancestorChain(element).every((node) => !elementHides(node));
}

export function collectVisibleText(element: Element): string {
  let out = '';
  drainBounded([...element.childNodes], (node) => {
    if (node.nodeType === node.TEXT_NODE) {
      out += node.textContent ?? '';
      return [];
    }
    if (!(node instanceof Element) || elementHides(node)) return [];
    return [...node.childNodes];
  });
  return out;
}
