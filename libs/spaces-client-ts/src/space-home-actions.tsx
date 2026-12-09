import type {
  GameClientAction,
  GameQuickActionKind,
} from '@libs/spaces-shared-ts/game';
import {
  GAME_TILE_MOTIFS,
  type GameTileMotif,
} from '@pkgs/game-ui-client-ts/game-tile';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { SpaceLauncherAction } from '@pkgs/space-ui-client-ts/space-launcher';

export type SpaceActionGame = {
  readonly id: string;
  readonly title: string;
  readonly players?: number | undefined;
  readonly motif: string;
  readonly family?: string | undefined;
  readonly mode?: { readonly game: string } | undefined;
  readonly actions?: readonly GameClientAction[] | undefined;
};

export type SpaceActionCopy = (
  gameName: string,
  kind: GameQuickActionKind,
  players: number
) => { readonly title: string; readonly caption: string };

const MAX_QUICK_ACTIONS = 6;
const MAX_RECENT_ACTIONS = 6;

export const SPACE_QUICK_ACTIONS_TEST_ID = 'space-quick-actions';
export const SPACE_RECENT_ACTIONS_TEST_ID = 'space-recent-actions';

export function spaceQuickActionTestId(gameId: string, screen: string): string {
  return `space-quick-action-${gameId}-${screen}`;
}

export function spaceRecentActionTestId(
  gameId: string,
  screen: string
): string {
  return `space-recent-action-${gameId}-${screen}`;
}

export function encodeSpaceActionKey(gameId: string, screen: string): string {
  return `${gameId}:${screen}`;
}

export function decodeSpaceActionKey(
  raw: string
): { readonly gameId: string; readonly screen: string } | null {
  const split = raw.indexOf(':');
  if (split <= 0 || split >= raw.length - 1) return null;
  const gameId = raw.slice(0, split);
  const screen = raw.slice(split + 1);
  if (screen.includes(':')) return null;
  return { gameId, screen };
}

export function useSpaceActionCopy(): SpaceActionCopy {
  const { t } = useLingui();
  return (gameName, kind, players) => {
    switch (kind) {
      case 'puzzles':
        return {
          title: t`Play ${gameName} puzzles`,
          caption: t`Rated puzzles`,
        };
      case 'puzzle-packs':
        return {
          title: t`Play ${gameName} puzzles`,
          caption: t`Puzzle packs`,
        };
      case 'matchmaking':
        return {
          title: t`${gameName} matchmaking`,
          caption: players > 2 ? t`Find opponents` : t`Find an opponent`,
        };
      case 'vs-bot':
        return {
          title: t`Play ${gameName} vs bots`,
          caption: t`Solo against bots`,
        };
      case 'vs-human':
        return {
          title: t`Play ${gameName} with friends`,
          caption: t`People in this space`,
        };
      case 'puzzle-build':
        return {
          title: t`Create ${gameName} puzzles`,
          caption: t`Build your own`,
        };
      case 'learn':
        return {
          title: t`Learn ${gameName}`,
          caption: t`How to play`,
        };
    }
  };
}

function resolveMotif(motif: string): GameTileMotif | null {
  return GAME_TILE_MOTIFS.find((each) => each === motif) ?? null;
}

function actionGameName(game: SpaceActionGame): string {
  const isPrimary = game.family === undefined || game.id === game.family;
  return isPrimary ? (game.mode?.game ?? game.title) : game.title;
}

function toLauncherAction(
  game: SpaceActionGame,
  action: GameClientAction,
  copy: SpaceActionCopy,
  testId: string
): SpaceLauncherAction | null {
  const motif = resolveMotif(game.motif);
  if (motif === null) return null;
  const words = copy(actionGameName(game), action.kind, game.players ?? 1);
  return {
    key: encodeSpaceActionKey(game.id, action.screen),
    gameKey: game.id,
    screen: action.screen,
    title: words.title,
    caption: words.caption,
    motif,
    testId,
  };
}

function primaryGames(
  games: readonly SpaceActionGame[]
): readonly SpaceActionGame[] {
  const seen = new Set<string>();
  const result: SpaceActionGame[] = [];
  for (const game of games) {
    const family = game.family ?? game.id;
    if (seen.has(family)) continue;
    const primary = games.find((entry) => entry.id === family) ?? game;
    seen.add(family);
    result.push(primary);
  }
  return result;
}

function fallbackQuickCandidates(
  games: readonly SpaceActionGame[],
  present: number
): readonly {
  readonly game: SpaceActionGame;
  readonly action: GameClientAction;
}[] {
  const order: readonly GameQuickActionKind[] =
    present >= 2
      ? ['vs-human', 'puzzles', 'matchmaking', 'puzzle-packs', 'vs-bot']
      : ['puzzles', 'matchmaking', 'puzzle-packs', 'vs-bot'];
  const result: {
    readonly game: SpaceActionGame;
    readonly action: GameClientAction;
  }[] = [];
  for (const kind of order) {
    for (const game of games) {
      const action = game.actions?.find((entry) => entry.kind === kind);
      if (action !== undefined) result.push({ game, action });
    }
  }
  return result;
}

export function spaceQuickActions(
  games: readonly SpaceActionGame[],
  present: number,
  copy: SpaceActionCopy
): readonly SpaceLauncherAction[] {
  const primaries = primaryGames(games);
  const featured = primaries.flatMap((game) =>
    (game.actions ?? [])
      .filter((action) => action.featured === true)
      .map((action) => ({ game, action }))
  );
  const candidates =
    featured.length > 0
      ? featured
      : fallbackQuickCandidates(primaries, present);
  const out: SpaceLauncherAction[] = [];
  const seen = new Set<string>();
  for (const { game, action } of candidates) {
    if (out.length >= MAX_QUICK_ACTIONS) break;
    const key = encodeSpaceActionKey(game.id, action.screen);
    if (seen.has(key)) continue;
    const built = toLauncherAction(
      game,
      action,
      copy,
      spaceQuickActionTestId(game.id, action.screen)
    );
    if (built === null) continue;
    seen.add(key);
    out.push(built);
  }
  return out;
}

export function spaceRecentActions(
  games: readonly SpaceActionGame[],
  historyKeys: readonly string[],
  copy: SpaceActionCopy
): readonly SpaceLauncherAction[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  const out: SpaceLauncherAction[] = [];
  const seen = new Set<string>();
  for (const raw of historyKeys) {
    if (out.length >= MAX_RECENT_ACTIONS) break;
    if (seen.has(raw)) continue;
    const parsed = decodeSpaceActionKey(raw);
    if (parsed === null) continue;
    const game = byId.get(parsed.gameId);
    const action = game?.actions?.find(
      (entry) => entry.screen === parsed.screen
    );
    if (game === undefined || action === undefined) continue;
    const built = toLauncherAction(
      game,
      action,
      copy,
      spaceRecentActionTestId(game.id, action.screen)
    );
    if (built === null) continue;
    seen.add(raw);
    out.push(built);
  }
  return out;
}
