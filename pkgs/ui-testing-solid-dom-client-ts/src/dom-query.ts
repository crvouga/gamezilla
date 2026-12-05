import { ancestorChain } from './dom-bounds';
import { isDomVisible } from './dom-visibility';

export const ACTOR_ATTR = 'data-actor';

function escapeAttrValue(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

export function testIdSelector(testId: string): string {
  return `[data-testid="${escapeAttrValue(testId)}"]`;
}

function belongsToOtherActor(
  element: Element,
  container: Element | null
): boolean {
  const owner = element.closest(`[${ACTOR_ATTR}]`);
  if (owner === null) return false;
  return owner !== container;
}

export function queryActorTestId(
  document: Document,
  container: Element | null,
  testId: string
): Element | null {
  const selector = testIdSelector(testId);
  const scoped =
    container === null ? null : queryWithinTestId(container, testId);
  if (scoped !== null && isDomVisible(scoped)) return scoped;
  const portals = Array.from(document.querySelectorAll(selector)).filter(
    (element) =>
      !container?.contains(element) && !belongsToOtherActor(element, container)
  );
  return portals.find(isDomVisible) ?? scoped ?? portals[0] ?? null;
}

export function queryWithinTestId(
  parent: Element,
  testId: string
): Element | null {
  const matches = parent.querySelectorAll(testIdSelector(testId));
  return Array.from(matches).find(isDomVisible) ?? matches[0] ?? null;
}

export function elementTestIdPath(
  element: Element,
  container: Element | null
): readonly string[] {
  const path: string[] = [];
  for (const current of ancestorChain(element, container)) {
    const id = current.getAttribute('data-testid');
    if (id !== null && id !== '') path.unshift(id);
  }
  return path;
}

export function queryActorTestIdPath(
  document: Document,
  container: Element | null,
  path: readonly string[]
): Element | null {
  const first = path[0];
  if (first === undefined) return null;
  let current = queryActorTestId(document, container, first);
  for (const id of path.slice(1)) {
    if (current === null) return null;
    current = queryWithinTestId(current, id);
  }
  return current;
}

export function asElement(node: unknown): Element {
  if (node instanceof Element) return node;
  throw new TypeError('solid-dom: host node is not a DOM Element');
}
