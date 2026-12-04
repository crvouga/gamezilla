import { expect } from 'bun:test';
import {
  inMatchedGame,
  matchedGameOf,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { setMultiplayerConnection } from '@libs/game-matchmaking-harness-ts/multiplayer-connection';
import {
  multiplayerText,
  multiplayerView,
} from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { openFindingAnOpponentIfAny } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { gameOf } from './game-world';
import { isMultiplayerGame } from './memo-guards';

const lastKnownKey = (actor: string) => `multiplayer:offline-board:${actor}`;

export function playsMatchedGames(w: HarnessWorld, actor: string): boolean {
  return inMatchedGame(w) || w.memo.has(`multiplayer:searching:${actor}`);
}

export async function rememberLastKnownBoard(w: HarnessWorld, actor: string) {
  if (w.memo.has(lastKnownKey(actor))) return;
  const game = (await w.s.read(multiplayerView, actor)).game;
  if (game !== null) w.memo.set(lastKnownKey(actor), game);
}

export function lastKnownBoard(
  w: HarnessWorld,
  actor: string
): MultiplayerGame {
  const game: unknown = w.memo.get(lastKnownKey(actor));
  if (!isMultiplayerGame(game))
    throw new Error(`${actor}'s device knew no board`);
  return game;
}

export async function deviceOffline(w: HarnessWorld, actor: string) {
  await w.s.apply(openFindingAnOpponentIfAny, actor, gameOf(w).shared.id);
  await rememberLastKnownBoard(w, actor);
  await w.s.apply(setMultiplayerConnection, actor, false);
  await w.s.until(
    async (s) =>
      (await multiplayerText(s, actor, 'multiplayer-offline')) ??
      (await multiplayerText(s, actor, 'multiplayer-waiting-offline')),
    { pred: (shown) => shown !== null }
  );
}

export async function keepsLastKnownBoard(w: HarnessWorld, actor: string) {
  expect(await matchedGameOf(w, actor)).toEqual(lastKnownBoard(w, actor));
}
