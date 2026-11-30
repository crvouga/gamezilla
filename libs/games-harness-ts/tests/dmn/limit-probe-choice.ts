import { defaultMatchChoice } from '@libs/game-matchmaking-shared-ts/match-choice';
import type { MatchmakingCapability } from '@pkgs/turn-game-shared-ts/game-rules';

export function limitProbeChoice(matchmaking: MatchmakingCapability): string {
  return defaultMatchChoice(matchmaking);
}
