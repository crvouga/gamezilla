export function hostingOverLimit(facts: {
  readonly live: readonly string[];
  readonly flagged: boolean;
  readonly rejected: ReadonlySet<string>;
  readonly stopped: ReadonlySet<string>;
  readonly invited: boolean;
}): boolean {
  if (facts.live.length === 0) return false;
  return (
    facts.flagged ||
    facts.live.some((id) => facts.rejected.has(id) && !facts.stopped.has(id)) ||
    facts.invited
  );
}
