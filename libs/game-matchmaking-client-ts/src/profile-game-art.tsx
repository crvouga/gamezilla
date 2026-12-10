import { useGamesRegistry } from '@libs/spaces-client-ts/games-registry-context';
import { GAME_TILE_MOTIFS, GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export function ProfileGameArt(props: {
  readonly gameId: string;
}): JSX.Element {
  const registry = useGamesRegistry();
  const motif = () => {
    const entry = registry.find((game) => game.id === props.gameId);
    return GAME_TILE_MOTIFS.find((each) => each === entry?.motif) ?? null;
  };
  return <Show when={motif()}>{(found) => <GameTile motif={found()} />}</Show>;
}
