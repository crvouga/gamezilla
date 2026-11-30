/**
 * Whether the app should find this person over their hosting limit on its
 * own. A refused create counts only while its optimistic space is still
 * live; a saved refusal for a space rolled back by sync is not a new event.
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
    facts.live.some((id) => facts.rejected.has(id) && !facts.ended.has(id)) ||
    facts.invited
  );
}
