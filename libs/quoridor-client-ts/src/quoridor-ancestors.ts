const MAX_ANCESTOR_DEPTH = 1024;

export function ancestorsOf(element: Element): HTMLElement[] {
  const ancestors: HTMLElement[] = [];
  let parent = element.parentElement;
  for (let depth = 0; parent && depth < MAX_ANCESTOR_DEPTH; depth++) {
    ancestors.push(parent);
    parent = parent.parentElement;
  }
  return ancestors;
}
