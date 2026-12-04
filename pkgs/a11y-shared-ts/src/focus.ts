import { tagOf } from './roles';
import { isInert, isRendered } from './visibility';

export function parseTabIndex(raw: string | null): number | null {
  if (raw === null) return null;
  const match = /^[\t\n\f\r ]*([-+]?\d+)/.exec(raw);
  if (match === null || match[1] === undefined) return null;
  return Number.parseInt(match[1], 10);
}

const DISABLEABLE = new Set([
  'button',
  'fieldset',
  'input',
  'optgroup',
  'option',
  'select',
  'textarea',
]);

function inDisabledFieldset(element: Element): boolean {
  const fieldset = element.parentElement?.closest('fieldset[disabled]') ?? null;
  if (fieldset === null) return false;
  const legend = Array.from(fieldset.children).find(
    (child) => tagOf(child) === 'legend'
  );
  return legend === undefined || !legend.contains(element);
}

export function isDisabled(element: Element): boolean {
  if (!DISABLEABLE.has(tagOf(element))) return false;
  return element.hasAttribute('disabled') || inDisabledFieldset(element);
}

function isSummaryOfDetails(element: Element): boolean {
  const parent = element.parentElement;
  if (parent === null || tagOf(parent) !== 'details') return false;
  return parent.querySelector(':scope > summary') === element;
}

function contentEditable(element: Element): boolean {
  const value = element.getAttribute('contenteditable');
  return value === '' || value?.toLowerCase() === 'true';
}

export function isNativelyFocusable(element: Element): boolean {
  const tag = tagOf(element);
  if (tag === 'a' || tag === 'area') return element.hasAttribute('href');
  if (tag === 'input') return element.getAttribute('type') !== 'hidden';
  if (['button', 'select', 'textarea', 'iframe'].includes(tag)) return true;
  if (tag === 'audio' || tag === 'video') {
    return element.hasAttribute('controls');
  }
  if (tag === 'summary') return isSummaryOfDetails(element);
  return contentEditable(element);
}

export function tabIndexOf(element: Element): number | null {
  const parsed = parseTabIndex(element.getAttribute('tabindex'));
  if (parsed !== null) return parsed;
  return isNativelyFocusable(element) ? 0 : null;
}

export function isFocusable(element: Element): boolean {
  if (tabIndexOf(element) === null) return false;
  if (isDisabled(element) || isInert(element)) return false;
  return isRendered(element);
}

export function isSequentiallyFocusable(element: Element): boolean {
  return isFocusable(element) && (tabIndexOf(element) ?? -1) >= 0;
}

function radioGroupKey(element: Element): string | null {
  if (tagOf(element) !== 'input') return null;
  if (element.getAttribute('type') !== 'radio') return null;
  const name = element.getAttribute('name');
  if (name === null || name.length === 0) return null;
  const form = element.closest('form');
  const formIndex = form === null ? -1 : indexIn(element.ownerDocument, form);
  return `${String(formIndex)}:${name}`;
}

function indexIn(doc: Document, element: Element): number {
  return Array.from(doc.getElementsByTagName('*')).indexOf(element);
}

function isChecked(element: Element): boolean {
  return 'checked' in element && element.checked === true;
}

function collapseRadioGroups(order: readonly Element[]): Element[] {
  const groups = new Map<string, Element[]>();
  for (const element of order) {
    const key = radioGroupKey(element);
    if (key === null) continue;
    groups.set(key, [...(groups.get(key) ?? []), element]);
  }
  const keep = new Set<Element>();
  for (const members of groups.values()) {
    const stop = members.find(isChecked) ?? members[0];
    if (stop !== undefined) keep.add(stop);
  }
  return order.filter(
    (element) => radioGroupKey(element) === null || keep.has(element)
  );
}

export function treeOrder(root: Element): Element[] {
  return [root, ...Array.from(root.querySelectorAll('*'))];
}

export function sequentialFocusOrder(root: Element): Element[] {
  const focusable = treeOrder(root).filter(isSequentiallyFocusable);
  const positive = focusable
    .filter((element) => (tabIndexOf(element) ?? 0) > 0)
    .map((element, index) => ({ element, index }))
    .sort(
      (a, b) =>
        (tabIndexOf(a.element) ?? 0) - (tabIndexOf(b.element) ?? 0) ||
        a.index - b.index
    )
    .map(({ element }) => element);
  const zero = focusable.filter((element) => tabIndexOf(element) === 0);
  return collapseRadioGroups([...positive, ...zero]);
}

function follows(element: Element, anchor: Element): boolean {
  const FOLLOWING = 4;
  return (anchor.compareDocumentPosition(element) & FOLLOWING) !== 0;
}

function neighbourInOrder(
  order: readonly Element[],
  at: number,
  backwards: boolean
): Element | null {
  return order[backwards ? at - 1 : at + 1] ?? null;
}

function edgeOfOrder(
  order: readonly Element[],
  backwards: boolean
): Element | null {
  return (backwards ? order.at(-1) : order[0]) ?? null;
}

function neighbourOutside(
  order: readonly Element[],
  current: Element,
  backwards: boolean
): Element | null {
  const after = order.filter((element) => follows(element, current));
  const before = order.filter((element) => !follows(element, current));
  return (backwards ? before.at(-1) : after[0]) ?? null;
}

export function nextInFocusOrder(
  root: Element,
  current: Element | null,
  backwards = false
): Element | null {
  const order = sequentialFocusOrder(root);
  const at = current === null ? -1 : order.indexOf(current);
  if (at >= 0) return neighbourInOrder(order, at, backwards);
  if (current === null || current === root || !root.contains(current)) {
    return edgeOfOrder(order, backwards);
  }
  return neighbourOutside(order, current, backwards);
}
