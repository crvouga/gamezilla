import { offeredMatchChoices } from '@libs/game-matchmaking-shared-ts/match-choice';
import type { ProfileFinishedMatch } from '@libs/game-matchmaking-shared-ts/profile-finished-matches';
import { useGamesRegistry } from '@libs/spaces-client-ts/games-registry-context';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { GAME_TILE_MOTIFS } from '@pkgs/ui-root-client-ts/game-tile';

/** Resolve a historical match from its game choice, or its position for older records. */
export function useProfileMatchGame() {
  const rules = useTurnGames();
  const clients = new Map(useGamesRegistry().map((game) => [game.id, game]));
  const byChoice = new Map(
    offeredMatchChoices(rules).map(({ id }) => [id, rules.forControl(id).id])
  );
  const { t } = useLingui();
  return (match: Pick<ProfileFinishedMatch, 'time_control' | 'fen'>) => {
    const id =
      byChoice.get(match.time_control ?? '') ??
      rules.games.find((game) => game.rules.recognizes(match.fen))?.rules.id;
    const client = clients.get(id ?? '');
    return {
      id,
      name: client?.presentation?.name() ?? client?.title ?? t`Matched game`,
      motif: GAME_TILE_MOTIFS.find((motif) => motif === client?.motif),
    };
  };
}
