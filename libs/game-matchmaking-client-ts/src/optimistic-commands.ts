import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { computeOptimisticMove } from './optimistic-matchmaking';
import type {
  OptimisticCommandPort,
  OptimisticReadPort,
} from './optimistic-search-coordinator';

export {
  type OptimisticCommandPort,
  type OptimisticReadPort,
  runOptimisticBegin,
  runOptimisticNewOpponent,
  runOptimisticStop,
} from './optimistic-search-coordinator';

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
