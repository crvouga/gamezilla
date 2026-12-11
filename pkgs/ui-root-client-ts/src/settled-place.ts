// @io-wall-ok build
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';

const MAX_DEPTH = 128;
const SIDE_BY_SIDE = new Set(['flex-row', 'grid', 'inline-flex']);
const OUT_OF_FLOW = new Set(['absolute', 'fixed', 'hidden', 'sr-only']);
const HELD_SIZE = new Set(['flex-1', 'grow', 'absolute', 'fixed']);
const BOUNDARY = '[role="dialog"], [role="row"]';
const REPLACED_WHOLE = '[data-settles="together"], body';

function hasClass(element: Element, names: ReadonlySet<string>): boolean {
  return [...element.classList].some((name) => names.has(name));
}

function takesPlace(element: Element): boolean {
  return (
    !element.hasAttribute('hidden') &&
    !hasClass(element, OUT_OF_FLOW) &&
    (element.textContent.trim() !== '' ||
      element.querySelector('img, input, button, svg') !== null)
  );
}

function firstFollower(element: Element): Element | null {
  const parent = element.parentElement;
  if (parent === null || hasClass(parent, SIDE_BY_SIDE)) return null;
  const siblings = [...parent.children];
  return siblings.slice(siblings.indexOf(element) + 1).find(takesPlace) ?? null;
}

function holdsItsSize(element: Element): boolean {
  return element.matches(BOUNDARY) || hasClass(element, HELD_SIZE);
}

export function contentBelow(wait: Element): Element | null {
  let current: Element | null = wait;
  for (let depth = 0; depth < MAX_DEPTH && current !== null; depth++) {
    if (current !== wait && holdsItsSize(current)) return null;
    if (current.parentElement?.matches(REPLACED_WHOLE)) return null;
    const follower = firstFollower(current);
    if (follower !== null) return follower;
    current = current.parentElement;
  }
  return null;
}

function nameOf(element: Element): string {
  const id =
    element.getAttribute('data-testid') ??
    element.getAttribute('data-component') ??
    element.tagName.toLowerCase();
  return `${id} "${element.textContent.trim().slice(0, 40)}"`;
}

export function assertNothingBelow(wait: Element): void {
  if (process.env.NODE_ENV === 'production') return;
  const check: ReturnType<typeof hotAssert> = hotAssert();
  if (!check.isEnabled()) return;
  const below = contentBelow(wait);
  check.ok(
    below === null,
    `Loading content sits above ${below === null ? '' : nameOf(below)}, which jumps when the load settles. Put the wait last, hold its size, or wait for everything together.`
  );
}
