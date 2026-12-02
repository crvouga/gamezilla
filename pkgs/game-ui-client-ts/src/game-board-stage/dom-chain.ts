// Upper bound on DOM nesting walked by the layout helpers. Real layouts are
// a few dozen elements deep; the bound only keeps every walk finite.
const MAX_DOM_DEPTH = 4096;

export function ancestorsOf(element: HTMLElement): readonly HTMLElement[] {
  const found: HTMLElement[] = [];
  let parent = element.parentElement;
  for (let depth = 0; parent !== null && depth < MAX_DOM_DEPTH; depth++) {
    found.push(parent);
    parent = parent.parentElement;
  }
  return found;
}

export function previousSiblingsOf(
  element: Element | null | undefined
): readonly Element[] {
  const parent = element?.parentElement;
  if (!element || !parent) return [];
  const siblings = Array.from(parent.children);
  return siblings.slice(0, siblings.indexOf(element));
}

export function followingSiblingsOf(
  element: Element | null | undefined
): readonly Element[] {
  const parent = element?.parentElement;
  if (!element || !parent) return [];
  const siblings = Array.from(parent.children);
  return siblings.slice(siblings.indexOf(element) + 1);
}
