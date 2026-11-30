export const MAX_GAMES_IN_A_ROW = 3;

export type OpponentStreak = {
  readonly opponent: string;
  readonly games: number;
};

export function streakAfterGame(
  streak: OpponentStreak | null,
  opponent: string
): OpponentStreak {
  return streak !== null && streak.opponent === opponent
    ? { opponent, games: streak.games + 1 }
    : { opponent, games: 1 };
}

export function wantsRematch(
  streak: OpponentStreak | null,
  rematchWeight: number,
  draw: number
): boolean {
  if ((streak?.games ?? 1) >= MAX_GAMES_IN_A_ROW) return false;
  return draw < Math.max(0, Math.min(1, rematchWeight));
}
