import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameDefinition, SharedGameModule } from './game';
export function gameModules(
  games: readonly GameDefinition[]
): readonly GameDefinition[] {
  const rules = createTurnGames(
    games.flatMap((game) =>
      game.registration === undefined ? [] : [game.registration]
    )
  );
  const shared = new Map<string, SharedGameModule>();
  for (const game of games)
    for (const module of game.sharedModules ?? []) {
      const previous = shared.get(module.id);
      if (previous !== undefined && previous !== module)
        throw new Error(`Conflicting shared game module: ${module.id}`);
      shared.set(module.id, module);
    }
  return [
    ...games,
    ...[...shared.values()].map((module) => module.bind(rules)),
  ];
}
