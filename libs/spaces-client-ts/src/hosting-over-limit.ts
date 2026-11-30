/**
 * Whether the app should find this person over their hosting limit on its
 * own. Only someone who still hosts a live space can be: an old refused
 * create, a collapsed space or a standing invitation means nothing once the
 * space it was refused beside is gone, because another space is allowed.
 */
export function hostingOverLimit(facts: {
  readonly live: readonly string[];
  readonly flagged: boolean;
  readonly rejected: ReadonlySet<string>;
  readonly ended: ReadonlySet<string>;
  readonly invited: boolean;
}): boolean {
  if (facts.live.length === 0) return false;
  return (
    facts.flagged ||
    [...facts.rejected].some((id) => !facts.ended.has(id)) ||
    facts.invited
  );
}
