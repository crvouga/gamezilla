import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerDeadlineMs } from '@libs/game-matchmaking-shared-ts/multiplayer-clock';

export function unrecordedLiveResult(
  shown: MultiplayerGame | null,
  stored: MultiplayerGame | null
): string | null {
  return shown !== null &&
    shown.outcome !== 'ongoing' &&
    stored?.id === shown.id &&
    stored.outcome === 'ongoing' &&
    stored.turn === ''
    ? shown.id
    : null;
}

export function multiplayerSettleDue(
  shown: MultiplayerGame | null,
  stored: MultiplayerGame | null,
  nowMs: number
): string | null {
  if (shown === null) return null;
  const unrecorded = unrecordedLiveResult(shown, stored);
  if (unrecorded !== null) return unrecorded;
  const deadline = multiplayerDeadlineMs(shown);
  return deadline !== null && nowMs >= deadline ? shown.id : null;
}
