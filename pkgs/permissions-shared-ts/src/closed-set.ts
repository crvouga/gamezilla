export function isMember<T extends string>(
  allowed: readonly T[],
  value: unknown
): value is T {
  return allowed.some((candidate) => candidate === value);
}
