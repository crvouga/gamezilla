import { findNewOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-new-opponent-mutation';
import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import { stopFindingOpponentMutation } from '@libs/game-matchmaking-shared-ts/stop-finding-opponent-mutation';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  computeOptimisticMove,
  type OptimisticMatchmaking,
  type OptimisticSearchRow,
} from './optimistic-matchmaking';

export type OptimisticCommandPort = {
  readonly send: <A>(mutation: Mutation<A>, args: A) => Promise<void>;
  readonly spaceId: () => string;
  readonly requestId: () => string;
  readonly online: () => boolean;
  readonly now: () => number;
  readonly refresh: () => Promise<void>;
  readonly optimistic: OptimisticMatchmaking | undefined;
};

export type OptimisticReadPort = {
  readonly myId: () => string;
  readonly rawGame: () => MultiplayerGame | null;
  readonly rawSearch: () => OptimisticSearchRow | null;
};

export async function runOptimisticBegin(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort,
  input: { readonly timeControl: string; readonly requestId: string }
): Promise<void> {
  const optimistic = commands.optimistic;
  const token =
    optimistic !== undefined && commands.online()
      ? optimistic.startSearch({
          requestId: input.requestId,
          timeControl: input.timeControl,
          joinedAtMs: commands.now(),
          previousGameId: reads.rawGame()?.id ?? null,
        })
      : null;
  const task = commands
    .send(findOpponentMutation, {
      spaceId: commands.spaceId(),
      timeControl: input.timeControl,
      requestId: input.requestId,
    })
    .then(
      () => true,
      (error: unknown) => {
        if (token !== null) optimistic?.clearSearch(token);
        throw error;
      }
    );
  if (token !== null && optimistic !== undefined) {
    optimistic.trackBegin(
      token,
      task.catch(() => false)
    );
  }
  await task;
}

async function resolveInflightSearchId(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort,
  inflight: { readonly promise: Promise<boolean> },
  token: number
): Promise<string | null> {
  const optimistic = commands.optimistic;
  const created = await inflight.promise;
  if (!created || optimistic?.currentSearchToken() !== token) return null;
  if (reads.rawSearch()?.standing !== 'waiting') await commands.refresh();
  if (optimistic?.currentSearchToken() !== token) return null;
  return reads.rawSearch()?.search_id ?? null;
}

export async function runOptimisticStop(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort
): Promise<void> {
  const optimistic = commands.optimistic;
  const raw = reads.rawSearch();
  if (optimistic === undefined || !commands.online()) {
    await commands.send(stopFindingOpponentMutation, {
      searchId: raw?.search_id ?? 'no-search',
      requestId: commands.requestId(),
    });
    return;
  }
  const inflight = optimistic.inflightBegin();
  const token = optimistic.stopSearch(
    raw?.standing === 'waiting' ? raw.search_id : null
  );
  const searchId =
    inflight === null
      ? (reads.rawSearch()?.search_id ?? 'no-search')
      : await resolveInflightSearchId(reads, commands, inflight, token);
  if (searchId === null) {
    optimistic.clearSearch(token);
    return;
  }
  try {
    await commands.send(stopFindingOpponentMutation, {
      searchId,
      requestId: commands.requestId(),
    });
  } catch (error) {
    optimistic.clearSearch(token);
    throw error;
  }
}

export async function runOptimisticNewOpponent(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort
): Promise<void> {
  const raw = reads.rawGame();
  const requestId = commands.requestId();
  const optimistic = commands.optimistic;
  const token =
    optimistic !== undefined &&
    commands.online() &&
    raw !== null &&
    raw.time_control !== null
      ? optimistic.startSearch({
          requestId,
          timeControl: raw.time_control,
          joinedAtMs: commands.now(),
          previousGameId: raw.id,
        })
      : null;
  const task = commands
    .send(findNewOpponentMutation, {
      spaceId: commands.spaceId(),
      gameId: raw?.id ?? 'no-game',
      requestId,
    })
    .then(
      () => true,
      (error: unknown) => {
        if (token !== null) optimistic?.clearSearch(token);
        throw error;
      }
    );
  if (token !== null && optimistic !== undefined) {
    optimistic.trackBegin(
      token,
      task.catch(() => false)
    );
  }
  await task;
}

export async function runOptimisticMove(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort,
  rules: TurnGames,
  uci: string
): Promise<{ readonly optimisticApplied: boolean; readonly ok: boolean }> {
  const game = reads.rawGame();
  if (game === null) return { optimisticApplied: false, ok: true };
  const optimistic = commands.optimistic;
  const next =
    optimistic !== undefined && commands.online()
      ? computeOptimisticMove(
          game,
          { actorId: reads.myId(), uci, nowMs: commands.now() },
          rules
        )
      : null;
  const token =
    next === null || optimistic === undefined
      ? null
      : optimistic.applyGame({
          kind: 'move',
          gameId: game.id,
          baseRevision: game.revision,
          next,
        });
  try {
    await commands.send(playMultiplayerMoveMutation, {
      spaceId: commands.spaceId(),
      gameId: game.id,
      revision: game.revision,
      uci,
      requestId: commands.requestId(),
    });
    return { optimisticApplied: token !== null, ok: true };
  } catch {
    if (token !== null) optimistic?.clearGame(token);
    return { optimisticApplied: token !== null, ok: false };
  }
}

export async function sendWithGamePatch(
  commands: OptimisticCommandPort,
  apply: () => number | null,
  run: () => Promise<void>
): Promise<void> {
  const token = commands.online() ? apply() : null;
  try {
    await run();
  } catch (error) {
    if (token !== null) commands.optimistic?.clearGame(token);
    throw error;
  }
}
