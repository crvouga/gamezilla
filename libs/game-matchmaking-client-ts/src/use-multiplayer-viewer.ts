import type {
  MultiplayerGame,
  MultiplayerSide,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  multiplayerOwner,
  multiplayerSideOf,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import type { Accessor } from 'solid-js';
import type { MultiplayerViewer } from './multiplayer-seat';
import { useShownName } from './use-shown-name';

function winningSide(game: MultiplayerGame): MultiplayerSide | undefined {
  return multiplayerSides(game).find((side) => side === game.outcome);
}

export function useMultiplayerViewer(
  game: Accessor<MultiplayerGame>,
  myId: Accessor<string>
) {
  const ownSide = (): MultiplayerSide =>
    multiplayerSideOf(game(), myId()) ?? 'white';
  const participant = (): boolean => multiplayerSideOf(game(), myId()) !== null;
  const other = (): MultiplayerSide =>
    multiplayerSides(game()).find((side) => side !== ownSide()) ?? 'black';
  const opponentName = useShownName(() => multiplayerOwner(game(), other()));
  const winnerName = useShownName(() => {
    const winner = winningSide(game());
    return winner === undefined ? '' : multiplayerOwner(game(), winner);
  });
  const viewer = (): MultiplayerViewer => ({
    myId: myId(),
    participant: participant(),
    opponentName: opponentName(),
    opponentRating: game()[`${other()}_rating`] ?? '',
  });
  return { ownSide, participant, viewer, winnerName };
}
