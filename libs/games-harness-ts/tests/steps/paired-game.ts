import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { isMultiplayerGame } from './memo-guards';

export function pairedGame(w: HarnessWorld): MultiplayerGame {
  const game: unknown = w.memo.get('multiplayer:game');
  if (!isMultiplayerGame(game)) throw new Error('No matched game was set up');
  return game;
}
