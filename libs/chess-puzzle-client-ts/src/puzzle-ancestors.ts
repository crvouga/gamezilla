const MAX_ANCESTOR_DEPTH = 1024;

/** The element's ancestors, nearest first, bounded to a fixed depth. */
export function puzzleAncestors(
  element: Element | null | undefined
): HTMLElement[] {
  const ancestors: HTMLElement[] = [];
  let parent = element?.parentElement ?? null;
  for (let depth = 0; parent && depth < MAX_ANCESTOR_DEPTH; depth++) {
    ancestors.push(parent);
    parent = parent.parentElement;
  }
  return ancestors;
}
