const FRESH_NAME_ATTEMPTS = 1_000_000;

export function reserveFreshName(
  names: Set<string>,
  candidate: () => string
): string {
  for (let attempt = 0; attempt < FRESH_NAME_ATTEMPTS; attempt++) {
    const name = candidate();
    if (!names.has(name)) {
      names.add(name);
      return name;
    }
  }
  throw new Error('no unused identifier is left for a cached binding');
}
