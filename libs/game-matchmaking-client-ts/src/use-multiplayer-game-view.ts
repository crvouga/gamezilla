import { gameRecord } from '@libs/game-matchmaking-shared-ts/game-record';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import {
  bothHaveMoved,
  isFinished,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  type MultiplayerOfferStatus,
  multiplayerOfferStatus,
} from '@libs/game-matchmaking-shared-ts/multiplayer-offer';
import {
  multiplayerPeople,
  multiplayerSideOf,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { frameSwatch } from '@libs/game-session-client-ts/game-frame-look';
import { useClipboard } from '@pkgs/device-client-ts/solid';
import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createMemo } from 'solid-js';
import type {
  MultiplayerConfirm,
  MultiplayerGameCommands,
  MultiplayerGameView,
  MultiplayerMovesShown,
  MultiplayerRecordView,
} from './multiplayer-game-view';
import { timeControlText } from './time-control-name';
import type { MultiplayerControlsModel } from './use-multiplayer-controls';
import type { MultiplayerData } from './use-multiplayer-data';
import type { OwnBoard } from './use-own-board';
import { useShownName } from './use-shown-name';

function useGameRecord(
  game: Accessor<MultiplayerGame | null>
): Accessor<MultiplayerRecordView | null> {
  const rules = useTurnGames();
  const white = useShownName(() => game()?.white_id ?? '');
  const black = useShownName(() => game()?.black_id ?? '');
  const red = useShownName(() => game()?.red_id ?? '');
  const blue = useShownName(() => game()?.blue_id ?? '');
  return createMemo(() => {
    const current = game();
    if (current === null) return null;
    const record = gameRecord(
      current,
      { white: white(), black: black(), red: red(), blue: blue() },
      rules
    );
    return record === null ? null : { record, finalPosition: current.fen };
  });
}

function movesOf(
  view: OwnBoard,
  lookOf: (ply: number) => GameSeatLook | undefined
): MultiplayerMovesShown {
  const earlier = view.earlier();
  return {
    moves: view.moves().map((move) => ({ ...move, swatch: lookOf(move.ply) })),
    shownPly: view.shownPly(),
    reviewing: earlier === null ? null : { after: earlier.move?.name ?? null },
  };
}

type GameViewDeps = {
  readonly data: MultiplayerData;
  readonly view: OwnBoard;
  readonly rules: ReturnType<typeof useTurnGames>;
  readonly presentation: ReturnType<typeof useGamePresentation>;
};

function offerVotes(status: MultiplayerOfferStatus) {
  return status.agreed > 0 && status.total > 2
    ? { agreed: status.agreed, total: status.total }
    : undefined;
}

function commandsOf(
  game: MultiplayerGame,
  data: MultiplayerData,
  hasTurns: boolean
): Pick<
  MultiplayerGameView,
  'leave' | 'draw' | 'drawVotes' | 'rematch' | 'rematchVotes' | 'newOpponent'
> {
  const myId = data.myId();
  const playing = multiplayerSideOf(game, myId) !== null;
  const ongoing = playing && game.outcome === 'ongoing';
  const over = playing && game.outcome !== 'ongoing';
  const started = hasTurns
    ? bothHaveMoved(game)
    : data.execution()?.started === true;
  const drawStatus = multiplayerOfferStatus({
    game,
    open: ongoing,
    actorId: myId,
    offerBy: game.draw_offer_by,
    votes: game.draw_votes,
  });
  const rematchStatus = multiplayerOfferStatus({
    game,
    open: over && isFinished(game.outcome),
    actorId: myId,
    offerBy: game.rematch_offer_by,
    votes: game.rematch_votes,
  });
  return {
    leave: ongoing ? (started ? 'resign' : 'abort') : null,
    draw: drawStatus.state,
    drawVotes: offerVotes(drawStatus),
    rematch: rematchStatus.state,
    rematchVotes: offerVotes(rematchStatus),
    newOpponent: over,
  };
}

function flipOf(
  game: MultiplayerGame,
  hasTurns: boolean,
  { view, presentation }: GameViewDeps
): MultiplayerGameView['flip'] {
  return hasTurns && presentation(game.fen).canFlip
    ? { flipped: view.flipped() }
    : null;
}

function seatLookAt(
  game: MultiplayerGame,
  { rules, presentation }: GameViewDeps
): (ply: number) => GameSeatLook | undefined {
  return (ply) => {
    const sides = gameSides(rules.forPosition(game.fen));
    const side = sides[(ply - 1) % sides.length];
    return side === undefined
      ? undefined
      : frameSwatch(presentation(game.fen).frame.seats.look(side));
  };
}

function movesViewOf(
  game: MultiplayerGame,
  hasTurns: boolean,
  deps: GameViewDeps
): MultiplayerGameView['moves'] {
  if (!hasTurns) return null;
  return {
    ...movesOf(deps.view, seatLookAt(game, deps)),
    heading: deps.presentation(game.fen).moveHeading?.() || undefined,
  };
}

function gameViewOf(
  game: MultiplayerGame,
  deps: GameViewDeps,
  record: MultiplayerRecordView | null
): MultiplayerGameView {
  const { data, presentation, rules } = deps;
  const hasTurns = rules.turnsForPosition(game.fen) !== undefined;
  return {
    timeControl: timeControlText(game.time_control) || undefined,
    target: presentation(game.fen).frame.target?.(game.fen),
    players: multiplayerPeople(game).length,
    ...commandsOf(game, data, hasTurns),
    flip: flipOf(game, hasTurns, deps),
    moves: movesViewOf(game, hasTurns, deps),
    record,
  };
}

export function useMultiplayerGameView(
  data: MultiplayerData,
  view: OwnBoard
): Accessor<MultiplayerGameView | null> {
  const rules = useTurnGames();
  const presentation = useGamePresentation();
  const record = useGameRecord(data.game);
  const deps: GameViewDeps = { data, view, rules, presentation };
  return createMemo((): MultiplayerGameView | null => {
    const game = data.game();
    if (game === null) return null;
    return gameViewOf(game, deps, record());
  });
}

export function useMultiplayerGameCommands(
  controls: MultiplayerControlsModel,
  view: OwnBoard,
  ask: (kind: MultiplayerConfirm) => void
): MultiplayerGameCommands {
  const clipboard = useClipboard();
  return {
    offerDraw: controls.offerDraw,
    acceptDraw: controls.acceptDraw,
    declineDraw: controls.declineDraw,
    offerRematch: controls.offerRematch,
    acceptRematch: controls.acceptRematch,
    declineRematch: controls.declineRematch,
    newOpponent: controls.newOpponent,
    ask,
    flip: view.flip,
    chooseMove: view.chooseMove,
    stepBack: view.stepBack,
    stepForward: view.stepForward,
    goToStart: view.goToStart,
    returnToCurrent: view.returnToCurrent,
    copy: (text) => clipboard.writeText(text),
  };
}
