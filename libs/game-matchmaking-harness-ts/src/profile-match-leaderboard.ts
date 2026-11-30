import type { ProductHarness } from '@libs/harness-ts/harness';
import { multiplayerText } from './multiplayer-reads';

export function shownMatchStanding(
  s: ProductHarness,
  viewer: string,
  player: string
) {
  return multiplayerText(s, viewer, `profile-standing-${player}`);
}

export function shownEmptyMatchLeaderboard(s: ProductHarness, viewer: string) {
  return multiplayerText(s, viewer, 'profile-leaderboard-empty');
}

export function shownLeaderboardChoice(s: ProductHarness, viewer: string) {
  return multiplayerText(s, viewer, 'profile-leaderboard-game');
}
