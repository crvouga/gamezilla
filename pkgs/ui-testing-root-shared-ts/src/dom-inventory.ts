import type { Inventory, InventoryItem } from './inventory';

const MAX_DOM_DEPTH = 10_000;
const CONTROL_SELECTOR =
  'button,a,input,textarea,[role="button"],[role="checkbox"],[role="switch"]';
const FIELD_SELECTOR = 'input,textarea';

type Visibility = (element: Element) => boolean;

type Entry = { readonly item: InventoryItem; readonly isField: boolean };

function ancestry(element: Element): Element[] {
  const chain: Element[] = [];
  let current: Element | null = element;
  for (let depth = 0; depth < MAX_DOM_DEPTH && current !== null; depth++) {
    chain.push(current);
    current = current.parentElement;
  }
  if (current !== null)
    throw new RangeError(`DOM is nested deeper than ${MAX_DOM_DEPTH} elements`);
  return chain;
}

function hidesOwn(document: Document, node: Element): boolean {
  if (
    node.hasAttribute('hidden') ||
    node.hasAttribute('inert') ||
    node.getAttribute('aria-hidden') === 'true'
  )
    return true;
  const style = document.defaultView?.getComputedStyle(node);
  return (
    style?.display === 'none' ||
    style?.visibility === 'hidden' ||
    style?.opacity === '0'
  );
}

function visibleFrom(
  chain: readonly Element[],
  decided: Map<Element, boolean>,
  hides: (node: Element) => boolean
): boolean {
  let parentVisible = true;
  for (const node of [...chain].reverse()) {
    const known = decided.get(node);
    if (known !== undefined) {
      parentVisible = known;
      continue;
    }
    parentVisible = parentVisible && !hides(node);
    decided.set(node, parentVisible);
  }
  return parentVisible;
}

function visibilityOf(document: Document): Visibility {
  const decided = new Map<Element, boolean>();
  const hides = (node: Element) => hidesOwn(document, node);
  return (element) =>
    decided.get(element) ?? visibleFrom(ancestry(element), decided, hides);
}

function controlOf(element: Element): Element | null {
  return element.matches(CONTROL_SELECTOR)
    ? element
    : element.querySelector(FIELD_SELECTOR);
}

function isDisabled(control: Element): boolean {
  return (
    control.hasAttribute('disabled') ||
    control.getAttribute('aria-disabled') === 'true'
  );
}

function entryFor(element: Element, visible: Visibility): Entry | null {
  if (!visible(element)) return null;
  const testId = element.getAttribute('data-testid');
  if (testId === null) return null;
  const control = controlOf(element);
  if (control === null || isDisabled(control)) return null;
  const item: InventoryItem = {
    testId,
    role: control.getAttribute('role') ?? control.tagName.toLowerCase(),
    accessibleName:
      control.getAttribute('aria-label') ??
      element.getAttribute('aria-label') ??
      '',
    structuralPath: testId,
  };
  return { item, isField: control.matches(FIELD_SELECTOR) };
}

function textOf(element: Element): string {
  return (element.textContent ?? '').trim().slice(0, 256);
}

function screenOf(document: Document, visible: Visibility): string | null {
  return (
    [...document.querySelectorAll('[data-screen]')]
      .filter(visible)
      .at(-1)
      ?.getAttribute('data-screen') ?? null
  );
}

function errorsOf(document: Document, visible: Visibility): string[] {
  return [...document.querySelectorAll('[role="alert"]')]
    .filter(visible)
    .map((element) => (element.textContent ?? '').slice(0, 512));
}

export function readDomInventory(document: Document): Inventory {
  const visible = visibilityOf(document);
  const pressables: InventoryItem[] = [];
  const inputs: InventoryItem[] = [];
  for (const element of document.querySelectorAll('[data-testid]')) {
    const entry = entryFor(element, visible);
    if (entry === null) continue;
    if (entry.isField) inputs.push(entry.item);
    else pressables.push({ ...entry.item, text: textOf(element) });
  }
  return {
    pressables,
    inputs,
    canGoBack: pressables.some((item) => item.testId === 'nav-back'),
    screen: screenOf(document, visible),
    errors: errorsOf(document, visible),
  };
}

const INVENTORY_HELPERS = [
  ancestry,
  hidesOwn,
  visibleFrom,
  visibilityOf,
  controlOf,
  isDisabled,
  entryFor,
  textOf,
  screenOf,
  errorsOf,
  readDomInventory,
]
  .map((helper) => helper.toString())
  .join('\n');

export function readDomInventoryScript(): string {
  return `(function(){
const MAX_DOM_DEPTH = ${String(MAX_DOM_DEPTH)};
const CONTROL_SELECTOR = ${JSON.stringify(CONTROL_SELECTOR)};
const FIELD_SELECTOR = ${JSON.stringify(FIELD_SELECTOR)};
${INVENTORY_HELPERS}
return readDomInventory(document);
})()`;
}
