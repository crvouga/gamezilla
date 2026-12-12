import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import { useMultiplayerScopeQueries } from './use-multiplayer-data';
import { useUnfinishedGame } from './use-unfinished-game';

export const FIND_OPPONENT_OFFER = 'game-choice-multiplayer-offer';

/**
 * What finding an opponent offers, said under its choice in the game's
 * choices (`data-offer`): seeking for the host who may seek, finishing the
 * unfinished game first (returning to it is offered in place of seeking),
 * or watching the host's search and game for anyone else in the space.
 */
export function FindOpponentOffer(props: {
  /** What seeking is for, as the game says it. */
  readonly children: JSX.Element;
}): JSX.Element {
  const myId = useMyId();
  const { game, isLoading } = useUnfinishedGame();
  const spaceId = useSpaceRoomSessionId();
  const seeks = useSpaceCan(
    () => spaceId() ?? '',
    PERMISSION.matchmakingSeekForSpace
  );
  const scope = useMultiplayerScopeQueries(myId, spaceId);
  const searching = () => scope.searches.rows()[0]?.standing === 'waiting';
  const offer = (): string => {
    if (game() !== null) return 'return';
    return seeks() ? 'seek' : 'watch';
  };
  return (
    <Show
      when={!isLoading()}
      fallback={<Text variant="inherit">{props.children}</Text>}
    >
      <Text
        variant="inherit"
        testId={FIND_OPPONENT_OFFER}
        dataSet={{ offer: offer() }}
      >
        <Switch fallback={props.children}>
          <Match when={game()?.kind === 'custom'}>
            <Trans>Finish your game first</Trans>
          </Match>
          <Match when={game()?.kind === 'matched'}>
            <Trans>Finish your matched game first</Trans>
          </Match>
          <Match when={searching()}>
            <Trans>Searching for an opponent…</Trans>
          </Match>
        </Switch>
      </Text>
    </Show>
  );
}
