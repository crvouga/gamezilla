import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import {
  type CatalogueGameEntry,
  CatalogueGamesScreenView,
} from './catalogue-games-screen-view';

/**
 * The choice of game for loading puzzle catalogues, as a page under
 * administration: each row opens the game's loader at `gamePath(id)`.
 */
export function CatalogueGamesRoute(props: {
  readonly administration: Href;
  readonly games: readonly CatalogueGameEntry[];
  readonly gamePath: (gameId: string) => Href;
}): JSX.Element {
  const router = useRouter();
  const decision = useDecision(PERMISSION.puzzlesManage);
  const denial = useDenialView({
    get decision() {
      return decision();
    },
  });
  return (
    <CatalogueGamesScreenView
      administration={props.administration}
      games={props.games}
      denial={decision().allowed ? undefined : denial()}
      onOpen={(gameId) => router.push(props.gamePath(gameId))}
    />
  );
}
