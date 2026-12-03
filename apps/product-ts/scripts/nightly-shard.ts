export const NIGHTLY_SHARD_ENV = 'NIGHTLY_SHARD';

export type NightlyShard = { readonly index: number; readonly count: number };

export const WHOLE_SUITE: NightlyShard = { index: 0, count: 1 };

export function nightlyShard(env: NodeJS.ProcessEnv): NightlyShard {
  const raw = env[NIGHTLY_SHARD_ENV]?.trim() ?? '';
  if (raw === '') return WHOLE_SUITE;
  const match = /^(\d+)\/(\d+)$/.exec(raw);
  const k = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (match === null || k < 1 || k > count)
    throw new Error(
      `${NIGHTLY_SHARD_ENV}=${raw} is not a shard: want <k>/<n> with 1 <= k <= n`
    );
  return { index: k - 1, count };
}

export function formatShard(shard: NightlyShard): string {
  return `${String(shard.index + 1)}/${String(shard.count)}`;
}

export function shareOf<T>(items: readonly T[], shard: NightlyShard): T[] {
  return items.filter((_, position) => position % shard.count === shard.index);
}
