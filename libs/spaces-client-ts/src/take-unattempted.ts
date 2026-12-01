export function takeUnattempted(
  attempted: Set<string>,
  ids: readonly string[]
): readonly string[] {
  const fresh = ids.filter((id) => !attempted.has(id));
  for (const id of fresh) attempted.add(id);
  return fresh;
}
