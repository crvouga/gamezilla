export type DialogueQuery = Readonly<
  Record<string, string | number | boolean | null | undefined>
> & { readonly concept: string };

export type ResponseRule<T> = {
  readonly criteria: DialogueQuery;
  readonly response: T;
  readonly priority: number;
  readonly group: string;
  readonly once?: string;
  readonly interval?: number;
  readonly cooldown?: { readonly group: string; readonly duration: number };
  readonly rateLimit?: { readonly count: number; readonly window: number };
};

export type DialogueHistory<T> = {
  readonly last: T | null;
  readonly time: number;
  readonly counts: Readonly<Record<string, number>>;
  readonly lastUsed: Readonly<Record<string, number>>;
  readonly recent: readonly number[];
};

export function createHistory<T>(time = -Infinity): DialogueHistory<T> {
  return { last: null, time, counts: {}, lastUsed: {}, recent: [] };
}

export function increment(
  counts: Readonly<Record<string, number>>,
  key: string
) {
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

export function variation<T>(lines: readonly T[], count: number) {
  return lines.length ? lines[count % lines.length] : undefined;
}

function rateLimited(
  recent: readonly number[],
  limit: { count: number; window: number },
  now: number
) {
  return now - (recent.at(-limit.count) ?? -Infinity) < limit.window;
}

function suppression<T>(
  rule: ResponseRule<T>,
  history: DialogueHistory<T>,
  now: number
) {
  const { once, interval, cooldown, rateLimit } = rule;
  if (once && history.lastUsed[once] !== undefined) return 'already used';
  if (rateLimit && rateLimited(history.recent, rateLimit, now))
    return 'rate limit';
  if (interval !== undefined && now - history.time < interval)
    return 'global cooldown';
  if (
    cooldown &&
    now - (history.lastUsed[cooldown.group] ?? -Infinity) < cooldown.duration
  )
    return 'group cooldown';
  return null;
}

function matches(query: DialogueQuery, criteria: DialogueQuery) {
  return Object.entries(criteria).every(
    ([key, value]) =>
      value !== undefined && Object.hasOwn(query, key) && query[key] === value
  );
}

function outranks<T>(candidate: ResponseRule<T>, current: ResponseRule<T>) {
  if (candidate.priority !== current.priority)
    return candidate.priority > current.priority;
  return (
    Object.keys(candidate.criteria).length >
    Object.keys(current.criteria).length
  );
}

export function selectResponse<T>(
  query: DialogueQuery,
  rules: readonly ResponseRule<T>[],
  history: DialogueHistory<T>,
  now: number
) {
  let best: ResponseRule<T> | null = null;
  let rejected: ResponseRule<T> | null = null;
  let reason = 'no matching rule';
  for (const rule of rules) {
    if (!matches(query, rule.criteria)) continue;
    const blocked = suppression(rule, history, now);
    if (!blocked) {
      if (!best || outranks(rule, best)) best = rule;
    } else if (!rejected || outranks(rule, rejected)) {
      rejected = rule;
      reason = blocked;
    }
  }
  return best ? { rule: best, reason: null } : { rule: null, reason };
}

export function recordResponse<T>(
  history: DialogueHistory<T>,
  rule: ResponseRule<T>,
  now: number
): DialogueHistory<T> {
  const { rateLimit } = rule;
  const lastUsed = { ...history.lastUsed };
  if (rule.once) lastUsed[rule.once] = now;
  if (rule.cooldown) lastUsed[rule.cooldown.group] = now;
  return {
    last: rule.response,
    time: now,
    lastUsed,
    counts: increment(history.counts, rule.group),
    recent: rateLimit
      ? [...history.recent.filter((time) => now - time < rateLimit.window), now]
      : history.recent,
  };
}
