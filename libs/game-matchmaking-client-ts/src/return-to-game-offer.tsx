import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { findNewOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-new-opponent-mutation';
import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import {
  LINKED_MULTIPLAYER_PARAM,
  SHARED_MATCHMAKING_SCREEN,
} from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { UserProfileAvatar } from '@libs/profile-client-ts/user-profile-avatar';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { spaceGameHref } from '@libs/spaces-client-ts/space-routes';
import {
  useGameScreen,
  useOpenSpaceGameScreen,
} from '@libs/spaces-client-ts/use-game-screen';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import {
  ReturnToGame,
  type ReturnToGamePlacement,
} from '@pkgs/game-ui-client-ts/return-to-game';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal, Show } from 'solid-js';
import { useMultiplayerSpaceWarming } from './use-multiplayer-data';
import { useHostedSpaceId } from './use-multiplayer-link-opening';
import { useShownName } from './use-shown-name';
import {
  type DailyMatchPreview,
  type LiveMatchPreview,
  type UnfinishedGame,
  useUnfinishedGame,
} from './use-unfinished-game';

const SEEKS: readonly string[] = [
  findOpponentMutation.name,
  findNewOpponentMutation.name,
];
const FINISH_FIRST: readonly string[] = ['limit_reached', 'restricted'];

export const RETURN_TO_GAME = 'return-to-game';

function useRefusedSeek() {
  const seeks = SEEKS.map((name) => useMutationFeedback(name));
  const [heard, setHeard] = createSignal<ReadonlySet<string>>(new Set());
  const refused = createMemo(() =>
    seeks.flatMap((feedback) => {
      const latest = feedback();
      return latest?.status === 'rejected' &&
        latest.code !== null &&
        FINISH_FIRST.includes(latest.code) &&
        !heard().has(latest.mutationId)
        ? [latest.mutationId]
        : [];
    })
  );
  return {
    told: () => refused().length > 0,
    hear: () => setHeard((was) => new Set([...was, ...refused()])),
  };
}

type OfferProps = {
  /** Which game waits. */
  readonly game: UnfinishedGame;
  readonly placement: ReturnToGamePlacement;
  /** Said as what must be finished first, in place of seeking. */
  readonly finishFirst: boolean;
  readonly onReturn: () => void;
};

/** The words of one offer, by the game that waits. Presentational. */
export function ReturnOffer(props: OfferProps): JSX.Element {
  const { t } = useLingui();
  const custom = () => props.game.kind === 'custom';
  const daily = () => (props.game.kind === 'matched' ? props.game.daily : null);
  const live = () =>
    props.game.kind === 'matched' ? props.game.live : undefined;
  const title = () => {
    if (props.finishFirst)
      return custom()
        ? t`Finish your game first`
        : t`Finish your matched game first`;
    return custom()
      ? t`Your game is under way`
      : t`Your matched game is waiting for you`;
  };
  return (
    <Show
      when={daily()}
      fallback={
        <Show
          when={live()}
          fallback={
            <ReturnToGame
              title={title()}
              action={
                custom()
                  ? t`Return to your game`
                  : t`Return to your matched game`
              }
              placement={props.placement}
              kind={props.game.kind}
              testId={RETURN_TO_GAME}
              onReturn={props.onReturn}
            />
          }
        >
          {(match) => (
            <LiveReturnCard
              match={match()}
              placement={props.placement}
              finishFirst={props.finishFirst}
              onReturn={props.onReturn}
            />
          )}
        </Show>
      }
    >
      {(match) => (
        <DailyReturnCard
          match={match()}
          placement={props.placement}
          finishFirst={props.finishFirst}
          onReturn={props.onReturn}
        />
      )}
    </Show>
  );
}

function LiveReturnCard(
  props: Omit<OfferProps, 'game'> & { match: LiveMatchPreview }
): JSX.Element {
  const { t } = useLingui();
  const name = useShownName(() => props.match.playerId);
  const turn = () => {
    if (props.match.myTurn) return t`Your move`;
    return name() ? t`Waiting for ${name()}` : '';
  };
  const title = () =>
    props.match.playerId && name()
      ? t`${props.match.game} with ${name()}`
      : props.match.game;
  return (
    <ReturnToGame
      title={title()}
      turn={turn()}
      leading={
        <UserProfileAvatar profileId={props.match.playerId || null} size="lg" />
      }
      caption={[
        props.match.timeControl,
        props.finishFirst && t`Finish your matched game first`,
      ]
        .filter(Boolean)
        .join(' · ')}
      action={t`Return to your matched game`}
      placement={props.placement}
      kind="matched"
      testId={RETURN_TO_GAME}
      onReturn={props.onReturn}
    />
  );
}

function DailyReturnCard(
  props: Omit<OfferProps, 'game'> & { match: DailyMatchPreview }
): JSX.Element {
  const { t } = useLingui();
  const name = useShownName(() => props.match.playerId);
  const turn = () => {
    if (props.match.myTurn) return t`Your move`;
    return name() ? t`Waiting for ${name()}` : '';
  };
  const title = () =>
    props.match.playerId && name()
      ? t`${props.match.game} with ${name()}`
      : props.match.game;
  return (
    <ReturnToGame
      title={title()}
      turn={turn()}
      leading={
        <UserProfileAvatar profileId={props.match.playerId || null} size="lg" />
      }
      caption={[
        props.match.figures,
        props.match.lastMove && t`Last move: ${props.match.lastMove}`,
        props.finishFirst && t`Finish your matched game first`,
      ]
        .filter(Boolean)
        .join(' · ')}
      action={t`Return to your matched game`}
      placement={props.placement}
      kind="matched"
      testId={RETURN_TO_GAME}
      onReturn={props.onReturn}
    />
  );
}

function useTabReturn(
  game: Accessor<UnfinishedGame | null>,
  hear: () => void
): () => void {
  const router = useRouter();
  const myId = useMyId();
  const hosted = useHostedSpaceId(myId);
  return () => {
    const target = game();
    if (target === null) return;
    hear();
    const spaceId = hosted.id();
    if (target.kind === 'matched' && spaceId !== null) {
      router.push(
        spaceGameHref(spaceId, target.gameId, {
          [LINKED_MULTIPLAYER_PARAM]: '1',
        })
      );
      return;
    }
    router.push(target.href);
  };
}

function useSpaceReturn(
  game: Accessor<UnfinishedGame | null>,
  hear: () => void
): () => void {
  const router = useRouter();
  const spaceId = useSpaceRoomSessionId();
  const isHost = useSpaceCan(
    () => spaceId() ?? '',
    PERMISSION.spacesSelectGame
  );
  const sync = useSyncEngine();
  const openGameScreen = useOpenSpaceGameScreen();
  return () => {
    const target = game();
    if (target === null) return;
    hear();
    if (
      target.kind === 'matched' &&
      spaceId() !== null &&
      isHost() &&
      sync.status().online
    ) {
      openGameScreen(target.gameId, SHARED_MATCHMAKING_SCREEN);
      return;
    }
    router.replace(target.href);
  };
}

/**
 * Docked above the tab bar, wherever the person is outside a space: the
 * way back to their unfinished game, on every device of theirs.
 */
export function ReturnToGameDock(): JSX.Element {
  const { game } = useUnfinishedGame();
  const seek = useRefusedSeek();
  const onReturn = useTabReturn(game, seek.hear);
  return (
    <Show when={game()} keyed>
      {(waiting) => (
        <ReturnOffer
          game={waiting}
          placement="dock"
          finishFirst={seek.told()}
          onReturn={onReturn}
        />
      )}
    </Show>
  );
}

/**
 * In a space, over whatever it shows, unless it shows the game's own board:
 * the game session's own space stays on it, and a space showing finding an
 * opponent shows the matched game (or offers it there, in place of
 * seeking). A seek refused for the game is told even on its board.
 */
export function ReturnToGameInSpace(): JSX.Element {
  useMultiplayerSpaceWarming();
  const { game } = useUnfinishedGame();
  const seek = useRefusedSeek();
  const onReturn = useSpaceReturn(game, seek.hear);
  const spaceId = useSpaceRoomSessionId();
  const screen = useGameScreen().screen;
  const onItsBoard = (waiting: UnfinishedGame): boolean =>
    waiting.kind === 'custom'
      ? waiting.spaceId === spaceId()
      : screen() === SHARED_MATCHMAKING_SCREEN;
  const shown = createMemo(() => {
    const waiting = game();
    if (waiting === null) return null;
    return seek.told() || !onItsBoard(waiting) ? waiting : null;
  });
  return (
    <Show when={shown()} keyed>
      {(waiting) => (
        <StackVertical
          width="full"
          maxWidth="prose"
          self="center"
          paddingX="lg"
          paddingTop="sm"
        >
          <ReturnOffer
            game={waiting}
            placement="inline"
            finishFirst={seek.told()}
            onReturn={onReturn}
          />
        </StackVertical>
      )}
    </Show>
  );
}

export function useReturnInsteadOfSeeking(
  game: Accessor<UnfinishedGame | null>
): () => void {
  const seek = useRefusedSeek();
  return useSpaceReturn(game, seek.hear);
}
