import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import type { GameActionItem } from '@pkgs/game-ui-client-ts/game-action-bar';
import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import type {
  GameFrameAction,
  GameFrameBoardProps,
  GameFrameBoardSession,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameArrival } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  Show,
  untrack,
} from 'solid-js';
import { frameTable } from './game-frame-table';
import type { FrameStatus } from './game-frame-view-types';
import { gameSessionCanMove } from './game-session-can-move';
import { useSeatNames } from './game-session-status';
import type { GameSessionReview } from './use-game-session-review';
import type { GameSessionScreenModel } from './use-game-session-screen';

export const BOARD_TEST_ID = 'game-session-board';

function gestureChoice(
  model: GameSessionScreenModel,
  action: string
): GameSessionInput {
  const game = model.current();
  const ply = game?.moves.length ?? 0;
  const side = model.mySide();
  return side !== null && game?.awaiting.includes(side) === true
    ? { operation: 'commit', commitment: action, ply }
    : { operation: 'move', uci: action, ply };
}

export function gameSessionDrawToAnswer(
  model: GameSessionScreenModel
): boolean {
  const game = model.current();
  if (game === null || model.mySide() === null || !model.canPlay())
    return false;
  const offer = game.drawOfferedBy;
  return (
    offer !== '' &&
    offer !== model.myId() &&
    !game.drawAcceptedBy.includes(model.myId())
  );
}

export type FrameBoard = {
  readonly session: Accessor<GameFrameBoardSession<JSX.Element> | null>;
  readonly position: Accessor<string>;
  readonly interactive: Accessor<boolean>;
  readonly orientation: Accessor<GameSide>;
};

type BoardState = {
  readonly position: Accessor<string>;
  readonly interactive: Accessor<boolean>;
  readonly orientation: Accessor<GameSide>;
  readonly syncKey: Accessor<number>;
  readonly arrival: Accessor<GameArrival | null>;
  readonly onAction: (action: string) => void;
};

function useFrameBoardProps(
  model: GameSessionScreenModel,
  review: GameSessionReview,
  state: BoardState
): GameFrameBoardProps {
  const sounds = useSoundsPreference();
  const presentation = useGamePresentation();
  const names = useSeatNames(model);
  const simulation = model.simulation;
  const live = (): boolean => review.live();
  return {
    get simulation() {
      return live() && simulation.active() ? simulation.controls() : undefined;
    },
    get position() {
      return state.position();
    },
    get lastAction() {
      return live() && simulation.active() ? null : review.lastAction();
    },
    get orientation() {
      return state.orientation();
    },
    get interactive() {
      return state.interactive();
    },
    get sound() {
      return !sounds.muted();
    },
    get syncKey() {
      return state.syncKey();
    },
    get arrival() {
      return state.arrival();
    },
    onAction: state.onAction,
    testId: BOARD_TEST_ID,
    get setup() {
      return model.privateSetup.own();
    },
    get hand() {
      return live() ? model.ownHand() : null;
    },
    get committed() {
      return live() ? (model.current()?.committed ?? []) : [];
    },
    get commitment() {
      return live() ? model.ownCommitment() : null;
    },
    get drawToAnswer() {
      return live() && gameSessionDrawToAnswer(model);
    },
    get viewer() {
      return model.mySide();
    },
    get seats() {
      const game = model.current();
      if (game === null) return [];
      const frame = presentation(game.fen).frame;
      return game.sides.map((side) => ({
        side,
        look: frame.seats.look(side),
        name: names[side](),
      }));
    },
  };
}

export function useFrameBoard(
  model: GameSessionScreenModel,
  review: GameSessionReview,
  arrival: Accessor<GameArrival | null>
): FrameBoard {
  const presentation = useGamePresentation();
  const cues = useGameCuePort();
  const simulation = model.simulation;
  const [reset, setReset] = createSignal(0);
  const position = createMemo(() =>
    review.live() && simulation.active()
      ? (simulation.position() ?? review.fen())
      : review.fen()
  );
  const interactive = createMemo(() => gameSessionCanMove(model, review));
  const orientation = createMemo(
    () =>
      frameTable(model.current()?.sides ?? [], model.mySide()).near ?? 'white'
  );
  const props = useFrameBoardProps(model, review, {
    position,
    interactive,
    orientation,
    syncKey: reset,
    arrival,
    onAction: (action) => {
      void model.choose(gestureChoice(model, action)).catch(() => {
        cues.play('refused');
        setReset((value) => value + 1);
      });
    },
  });
  const frame = createMemo(() => {
    const game = model.current();
    return game === null ? null : presentation(game.fen).frame;
  });
  const session = createMemo(() => {
    const current = frame();
    return current === null ? null : untrack(() => current.createBoard(props));
  });
  return { session, position, interactive, orientation };
}

export function frameActionItems(
  actions: readonly GameFrameAction[],
  testId: string
) {
  const boardActions: GameActionItem[] = [];
  const leadingBoardActions: GameActionItem[] = [];
  const sessionActions: GameActionItem[] = [];
  const groups = {
    'after-board': boardActions,
    'before-board': leadingBoardActions,
    session: sessionActions,
  };
  for (const action of actions) {
    groups[action.placement ?? 'after-board'].push({
      id: action.id,
      label: action.label,
      testId: `${testId}-${action.id}`,
      onPress: action.run,
      disabled: !action.enabled,
      emphasis: action.emphasis,
      pressed: action.pressed,
    });
  }
  return { boardActions, leadingBoardActions, sessionActions };
}

export function useBoardLineStatus(
  status: Accessor<FrameStatus | null>,
  board: FrameBoard,
  playing: Accessor<boolean>
): Accessor<FrameStatus | null> {
  const line = createMemo(() =>
    playing() ? (board.session()?.line?.() ?? null) : null
  );
  return createMemo(() => {
    const current = status();
    const words = line();
    return current === null || words === null
      ? current
      : { ...current, description: words, plainTurn: false };
  });
}

/** The board the frame mounted and, under it, the board's own controls. */
export function FrameBoardMount(props: { board: FrameBoard }): JSX.Element {
  return (
    <Show when={props.board.session()} keyed>
      {(session) => (
        <>
          <session.Board />
          <Show when={session.controls} keyed>
            {(Controls) => <Controls />}
          </Show>
        </>
      )}
    </Show>
  );
}
