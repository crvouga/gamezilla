import type {
  MultiplayerGame,
  MultiplayerSide,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  multiplayerOwner,
  multiplayerSideOf,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { UserProfileAvatar } from '@libs/profile-client-ts/user-profile-avatar';
import { UserUsername } from '@libs/profile-client-ts/user-username';
import type { GameResultPlayer } from '@pkgs/game-ui-client-ts/game-result/game-result-players';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import type { MultiplayerResultShown } from './multiplayer-result-card';
import {
  MultiplayerRatingChange,
  MultiplayerStatusDetail,
  MultiplayerStatusTitle,
  multiplayerStatusHasDetail,
} from './multiplayer-status';
import { useMultiplayerViewer } from './use-multiplayer-viewer';

export function multiplayerResultTone(
  game: Pick<MultiplayerGame, 'outcome'>,
  ownSide: string | null
): MultiplayerResultShown['tone'] {
  if (ownSide === null) return 'neutral';
  if (game.outcome === 'ongoing' || game.outcome === 'aborted')
    return 'neutral';
  if (game.outcome === 'draw') return 'drawn';
  return game.outcome === ownSide ? 'won' : 'lost';
}

type GameProps = { readonly game: MultiplayerGame; readonly myId: string };

function ResultTitle(props: GameProps): JSX.Element {
  const { viewer, winnerName } = useMultiplayerViewer(
    () => props.game,
    () => props.myId
  );
  return (
    <MultiplayerStatusTitle
      game={props.game}
      viewer={viewer()}
      winnerName={winnerName()}
      lowOnTime={null}
    />
  );
}

function ResultCaption(props: GameProps): JSX.Element {
  const { viewer, winnerName } = useMultiplayerViewer(
    () => props.game,
    () => props.myId
  );
  return (
    <MultiplayerStatusDetail
      game={props.game}
      viewer={viewer()}
      winnerName={winnerName()}
      lowOnTime={null}
      withoutRating
    />
  );
}

function ResultRating(props: GameProps): JSX.Element {
  const { viewer, winnerName } = useMultiplayerViewer(
    () => props.game,
    () => props.myId
  );
  return (
    <MultiplayerRatingChange
      game={props.game}
      viewer={viewer()}
      winnerName={winnerName()}
      lowOnTime={null}
    />
  );
}

function sideScore(game: MultiplayerGame, side: MultiplayerSide): string {
  if (game.outcome === 'draw') return '½';
  return game.outcome === side ? '1' : '0';
}

function resultPlayer(
  game: MultiplayerGame,
  side: MultiplayerSide
): GameResultPlayer {
  const person = multiplayerOwner(game, side);
  const rating = game[`${side}_rating`];
  return {
    id: side,
    name: <UserUsername profileId={person} withAt={false} />,
    avatar: <UserProfileAvatar profileId={person} size="lg" />,
    score: sideScore(game, side),
    winner: game.outcome === side,
    detail: rating ? (
      <Text variant="caption" tone="secondary" numeral>
        {rating}
      </Text>
    ) : undefined,
  };
}

export function multiplayerResultPlayers(
  game: MultiplayerGame,
  ownSide: MultiplayerSide | null
): MultiplayerResultShown['players'] {
  if (game.outcome === 'aborted' || game.outcome === 'ongoing')
    return undefined;
  const [one, two, ...rest] = [...multiplayerSides(game)].sort(
    (a, b) => Number(b === ownSide) - Number(a === ownSide)
  );
  if (!one || !two || rest.length > 0) return undefined;
  return [resultPlayer(game, one), resultPlayer(game, two)];
}

export function multiplayerResultShown(
  game: MultiplayerGame,
  myId: string
): MultiplayerResultShown {
  const participant = multiplayerSideOf(game, myId) !== null;
  const detailed = multiplayerStatusHasDetail({
    game,
    viewer: { myId, participant, opponentName: '', opponentRating: '' },
    winnerName: '',
    lowOnTime: null,
  });
  return {
    tone: multiplayerResultTone(game, multiplayerSideOf(game, myId)),
    aborted: game.outcome === 'aborted',
    drawn: game.outcome === 'draw',
    title: <ResultTitle game={game} myId={myId} />,
    caption: detailed ? <ResultCaption game={game} myId={myId} /> : undefined,
    rating: <ResultRating game={game} myId={myId} />,
    players: multiplayerResultPlayers(game, multiplayerSideOf(game, myId)),
  };
}
