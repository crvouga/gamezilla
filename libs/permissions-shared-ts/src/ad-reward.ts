import { ACTION, type AppQuota } from './permission-catalog';

export const AD_REWARDS_PER_DAY = 5;
export const AD_REWARD_UNITS: Readonly<Record<AppQuota, number>> = {
  [ACTION.puzzleRatedSolve]: 5,
  [ACTION.matchedGameStart]: 1,
};

export function adRewardQuota(quota: AppQuota): string {
  return `ad.reward:${quota}`;
}

export function utcDayStartMs(nowMs: number): number {
  const day = 86_400_000;
  return Math.floor(nowMs / day) * day;
}
