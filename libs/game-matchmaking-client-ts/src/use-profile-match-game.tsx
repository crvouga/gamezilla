import { useGamesRegistry } from '@libs/spaces-client-ts/games-registry-context';
import { GAME_TILE_MOTIFS } from '@pkgs/game-ui-client-ts/game-tile';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';

export function useProfileMatchGame() {
  const clients = new Map(useGamesRegistry().map((game) => [game.id, game]));
  const { t } = useLingui();
  return (id: string | null) => {
    const client = clients.get(id ?? '');
    return {
      id,
      name: client?.presentation?.name() ?? client?.title ?? t`Matched game`,
      motif: GAME_TILE_MOTIFS.find((motif) => motif === client?.motif),
    };
  };
}
