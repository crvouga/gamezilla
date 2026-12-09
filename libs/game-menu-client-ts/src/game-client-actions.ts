import type {
  GameClientAction,
  GameQuickActionKind,
} from '@libs/spaces-shared-ts/game';
import type { GameClient } from './game-client';
import { SHARED_GAME_SCREEN } from './shared-game-screens';

function actionEntries(
  game: GameClient
): readonly { readonly kind: GameQuickActionKind; readonly screen: string }[] {
  const capabilities = game.shared.registration?.capabilities;
  return [
    ...(game.puzzles === undefined
      ? []
      : [{ kind: 'puzzles' as const, screen: SHARED_GAME_SCREEN.puzzlesHome }]),
    ...(capabilities?.matchmaking === undefined
      ? []
      : [
          {
            kind: 'matchmaking' as const,
            screen: SHARED_GAME_SCREEN.matchmakingHome,
          },
        ]),
    ...(game.puzzleContent === undefined
      ? []
      : [
          {
            kind: 'puzzle-packs' as const,
            screen: SHARED_GAME_SCREEN.puzzlePacksHome,
          },
          {
            kind: 'puzzle-build' as const,
            screen: SHARED_GAME_SCREEN.puzzleBuildHome,
          },
        ]),
    ...(capabilities?.['vs-human'] === undefined
      ? []
      : [{ kind: 'vs-human' as const, screen: SHARED_GAME_SCREEN.vsHuman }]),
    ...(capabilities?.['vs-bot'] === undefined
      ? []
      : [{ kind: 'vs-bot' as const, screen: SHARED_GAME_SCREEN.vsBot }]),
    ...(game.lesson === undefined
      ? []
      : [{ kind: 'learn' as const, screen: SHARED_GAME_SCREEN.classroom }]),
  ];
}

export function buildGameClientActions(
  game: GameClient
): readonly GameClientAction[] {
  const featured = new Set(game.quickActions ?? []);
  return actionEntries(game).map((entry) =>
    featured.has(entry.kind) ? { ...entry, featured: true } : entry
  );
}

export function assertQuickActions(game: GameClient): void {
  if (game.quickActions === undefined) return;
  const offered = new Set(actionEntries(game).map((entry) => entry.kind));
  for (const kind of game.quickActions) {
    if (!offered.has(kind))
      throw new Error(
        `${game.shared.id}: quickActions includes "${kind}" which this game does not offer`
      );
  }
}
