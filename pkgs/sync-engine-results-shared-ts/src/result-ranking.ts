export type Ranked<T> = T & { readonly rank: number };

export type RankedEntry = {
  readonly id: string;
  readonly score: number;
};

export type RankingPolicy = {
  readonly higherIsBetter: boolean;
};

const DEFAULT_POLICY: RankingPolicy = { higherIsBetter: true };

function compareEntries(
  a: RankedEntry,
  b: RankedEntry,
  policy: RankingPolicy
): number {
  if (a.score !== b.score)
    return policy.higherIsBetter ? b.score - a.score : a.score - b.score;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function rankEntries<T extends RankedEntry>(
  entries: readonly T[],
  policy: RankingPolicy = DEFAULT_POLICY
): readonly Ranked<T>[] {
  const ordered = [...entries].sort((a, b) => compareEntries(a, b, policy));
  let rank = 0;
  return ordered.map((entry, index) => {
    if (entry.score !== ordered[index - 1]?.score) rank = index + 1;
    return { ...entry, rank };
  });
}

export function topEntries<T extends RankedEntry>(
  entries: readonly T[],
  count: number,
  policy: RankingPolicy = DEFAULT_POLICY
): { readonly entries: readonly Ranked<T>[]; readonly total: number } {
  const ranked = rankEntries(entries, policy);
  return { entries: ranked.slice(0, count), total: ranked.length };
}
