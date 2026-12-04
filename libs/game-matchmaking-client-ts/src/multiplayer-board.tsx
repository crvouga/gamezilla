import type {
  MultiplayerGame,
  MultiplayerSide,
} from '@libs/game-matchmaking-shared-ts/game-state';
import { awaitingSetups } from '@libs/game-matchmaking-shared-ts/game-state';
import {
  multiplayerSideOf,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { isDailyTimeControl } from '@libs/game-matchmaking-shared-ts/time-control';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import type { GameFrameBoardProps } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameArrival } from '@pkgs/turn-game-shared-ts/game-presentation';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createEffect, For } from 'solid-js';
import { MultiplayerFrameBoard } from './multiplayer-frame-board';
import type { MultiplayerViewer } from './multiplayer-seat';
import { MultiplayerSeat } from './multiplayer-seat';
import { MultiplayerStatus } from './multiplayer-status';
import { useLowOnTime } from './use-low-on-time';
import type { MatchRoomClient } from './use-match-room';
import type { SimulationReport } from './use-matched-cues';
import { useMatchedSimulation } from './use-matched-simulation';
import { useMultiplayerViewer } from './use-multiplayer-viewer';
import type { OwnBoard } from './use-own-board';

const otherSide = (side: MultiplayerSide): MultiplayerSide =>
  side === 'white' ? 'black' : 'white';

type BoardProps = {
  readonly game: MultiplayerGame;
  readonly room: MatchRoomClient | null;
  readonly myId: string;
  readonly connected: boolean;
  readonly moving: boolean;
  readonly syncKey: number;
  readonly arrival: GameArrival | null;
  readonly view: OwnBoard;
  readonly onMove: (uci: string) => Promise<void>;
  /** The viewer's own private setup in this game, if it has one. */
  readonly ownSetup: string | null;
  /** The viewer's own dealt hand in this game, if it deals hands. */
  readonly ownHand: string | null;
  readonly preparation?: JSX.Element;
  readonly information?: JSX.Element;
  /** A refused move, drawn on the board. */
  readonly feedback?: JSX.Element;
  /** Hears the board's own words about live play, for the status line. */
  readonly onBoardLine?: ((line: string | null) => void) | undefined;
  readonly onSimulation?: ((report: SimulationReport) => void) | undefined;
};

function OtherSeats(props: {
  readonly game: MultiplayerGame;
  readonly position: string;
  readonly near: MultiplayerSide;
  readonly ownSide: MultiplayerSide;
  readonly viewer: MultiplayerViewer;
}): JSX.Element {
  return (
    <StackVertical gap="sm">
      <For
        each={multiplayerSides(props.game).filter(
          (side) => side !== props.near
        )}
      >
        {(side) => (
          <MultiplayerSeat
            game={props.game}
            position={props.position}
            side={side}
            own={side === props.ownSide}
            near={false}
            viewer={props.viewer}
          />
        )}
      </For>
    </StackVertical>
  );
}

function gameMark(
  props: BoardProps & { readonly canMove: boolean },
  shown: string
): Record<string, string> {
  return {
    testid: 'multiplayer-game',
    'game-id': props.game.id,
    'can-move': String(props.canMove),
    'board-takes-moves': String(props.canMove && props.view.earlier() === null),
    daily: String(isDailyTimeControl(props.game.time_control)),
    revision: String(props.game.revision),
    fen: props.game.fen,
    'shown-position': shown,
    outcome: props.game.outcome,
    reason: props.game.reason ?? '',
  };
}

type StageProps = BoardProps & {
  readonly viewer: MultiplayerViewer;
  readonly ownSide: MultiplayerSide;
  readonly canMove: boolean;
  readonly simulation: ReturnType<typeof useMatchedSimulation>;
};

const boardPosition = (props: StageProps): string =>
  props.simulation.position() ?? props.view.earlier()?.fen ?? props.game.fen;

const boardLastAction = (props: StageProps) =>
  props.simulation.active()
    ? null
    : (props.view.moves()[props.view.shownPly() - 1]?.action ?? null);

const boardSimulation = (props: StageProps) =>
  props.simulation.active() ? props.simulation.controls() : undefined;

const drawToAnswer = (props: StageProps): boolean =>
  props.canMove &&
  Boolean(props.game.draw_offer_by) &&
  props.game.draw_offer_by !== props.myId;

function stageSeats(
  props: StageProps,
  presentation: ReturnType<typeof useGamePresentation>
) {
  const frame = presentation(props.game.fen).frame;
  return multiplayerSides(props.game).map((side) => ({
    side,
    look: frame.seats.look(side),
  }));
}

function useStageBoardProps(
  props: StageProps,
  nearSide: () => MultiplayerSide
): GameFrameBoardProps {
  const sounds = useSoundsPreference();
  const presentation = useGamePresentation();
  return {
    get position() {
      return boardPosition(props);
    },
    get lastAction() {
      return boardLastAction(props);
    },
    get simulation() {
      return boardSimulation(props);
    },
    get orientation() {
      return nearSide();
    },
    get interactive() {
      return props.canMove && props.view.earlier() === null;
    },
    get sound() {
      return !sounds.muted();
    },
    get syncKey() {
      return props.syncKey;
    },
    get arrival() {
      return props.arrival;
    },
    testId: 'multiplayer-board',
    get setup() {
      return props.ownSetup;
    },
    get hand() {
      return props.ownHand;
    },
    committed: [],
    commitment: null,
    get drawToAnswer() {
      return drawToAnswer(props);
    },
    get viewer() {
      return multiplayerSideOf(props.game, props.myId);
    },
    get seats() {
      return stageSeats(props, presentation);
    },
    onAction: (action) => {
      void props.onMove(action);
    },
  };
}

function BoardStage(props: StageProps): JSX.Element {
  const shown = () =>
    props.simulation.position() ?? props.view.earlier()?.fen ?? props.game.fen;
  const nearSide = (): MultiplayerSide =>
    props.view.flipped() ? otherSide(props.ownSide) : props.ownSide;
  const board = useStageBoardProps(props, nearSide);
  const lookup = useGamePresentation();
  const presentation = () => lookup(props.game.fen);
  return (
    <GameBoardStage
      seatCount={multiplayerSides(props.game).length}
      workspace={presentation().frame.boardWorkspace}
      viewportFit={presentation().frame.boardFit}
      align={presentation().frame.boardAlign}
      information={props.information}
      feedback={props.feedback}
      dataSet={gameMark(props, shown())}
      others={
        <OtherSeats
          game={props.game}
          position={board.position}
          near={nearSide()}
          ownSide={props.ownSide}
          viewer={props.viewer}
        />
      }
      own={
        <MultiplayerSeat
          game={props.game}
          position={board.position}
          side={nearSide()}
          own={nearSide() === props.ownSide}
          near
          viewer={props.viewer}
          connected={props.connected}
        />
      }
    >
      {props.preparation}
      <MultiplayerFrameBoard
        presentation={presentation()}
        board={board}
        onLine={props.onBoardLine}
      />
    </GameBoardStage>
  );
}

/**
 * The matched game's stage: the seats around the board on the position
 * this device shows, under whatever lies over it. The stage is one element
 * (`GameBoardStage`), so a screen can hold it still.
 */
export function MultiplayerBoard(props: BoardProps): JSX.Element {
  const simulation = useMatchedSimulation(
    () => props.game,
    () => props.room,
    () => props.myId,
    () => props.connected
  );
  const { ownSide, participant, viewer } = useMultiplayerViewer(
    () => props.game,
    () => props.myId
  );
  createEffect(
    () => (simulation.active() ? simulation.position() : null),
    (position) => {
      props.onSimulation?.({ gameId: props.game.id, position });
    }
  );
  const canMove = () =>
    participant() &&
    props.connected &&
    !props.moving &&
    props.game.outcome === 'ongoing' &&
    props.game.paused_at_ms === null &&
    !awaitingSetups(props.game) &&
    (simulation.active()
      ? !simulation.controls().paused && !simulation.controls().stale
      : props.game.turn === props.myId);
  return (
    <BoardStage
      {...props}
      viewer={viewer()}
      ownSide={ownSide()}
      canMove={canMove()}
      simulation={simulation}
    />
  );
}

/**
 * The one line that says where the matched game stands: whose turn, a
 * clock low on time, an offer. It is the screen's live announcement while
 * the game is played.
 */
export function MultiplayerGameStatus(props: {
  readonly game: MultiplayerGame;
  readonly myId: string;
  /** The board's own words about live play, said in place of the turn. */
  readonly boardLine?: string | null | undefined;
}): JSX.Element {
  const lowOnTime = useLowOnTime(() => props.game);
  const { viewer, winnerName } = useMultiplayerViewer(
    () => props.game,
    () => props.myId
  );
  return (
    <MultiplayerStatus
      game={props.game}
      viewer={viewer()}
      winnerName={winnerName()}
      lowOnTime={lowOnTime()}
      boardLine={props.boardLine}
    />
  );
}
