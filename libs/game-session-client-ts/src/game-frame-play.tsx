import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import type { GameActionItem } from '@pkgs/game-ui-client-ts/game-action-bar';
import {
  useBoardView,
  useLiveBoardControls,
  useSpaceSessionStatus,
} from '@pkgs/space-ui-client-ts/space-shell';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import type {
  GameFrameAction,
  GameFrameBoardProps,
  GameFrameBoardSession,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  GameArrival,
  GameSimulationControls,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type JSX, mergeProps } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  merge,
  Show,
  untrack,
} from 'solid-js';
import { browsePly } from './browse-ply';
import { frameTable } from './game-frame-table';
import type { FrameStatus } from './game-frame-view-types';
import { gameSessionCanMove } from './game-session-can-move';
import { useSeatNames } from './game-session-status';
import type { GameSessionReview } from './use-game-session-review';
import type {
  GameSessionFrameModel,
  GameSessionScreenModel,
} from './use-game-session-screen';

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

export function gameSessionDrawToAnswer(model: GameSessionFrameModel): boolean {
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
  readonly suggested: Accessor<string | null>;
  readonly onAction: (action: string) => void;
};

type FrameBoardPresentation = ReturnType<typeof useGamePresentation>;

function frameBoardSimulationProps(
  model: GameSessionScreenModel,
  review: GameSessionReview
) {
  const simulation = model.simulation;
  return {
    get simulation() {
      return review.live() && simulation.active()
        ? simulation.controls()
        : undefined;
    },
    get lastAction() {
      return review.live() && simulation.active() ? null : review.lastAction();
    },
  };
}

function frameBoardOwnProps(
  model: GameSessionScreenModel,
  review: GameSessionReview
) {
  const live = (): boolean => review.live();
  return {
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
  };
}

function frameBoardSeats(
  model: GameSessionScreenModel,
  presentation: FrameBoardPresentation,
  names: ReturnType<typeof useSeatNames>
) {
  const game = model.current();
  if (game === null) return [];
  const frame = presentation(game.fen).frame;
  return game.sides.map((side) => ({
    side,
    look: frame.seats.look(side),
    name: names[side](),
  }));
}

function frameBoardStateProps(state: BoardState) {
  return {
    get position() {
      return state.position();
    },
    get orientation() {
      return state.orientation();
    },
    get interactive() {
      return state.interactive();
    },
    get syncKey() {
      return state.syncKey();
    },
    get arrival() {
      return state.arrival();
    },
    get suggested() {
      return state.suggested();
    },
    onAction: state.onAction,
    testId: BOARD_TEST_ID,
  };
}

export function useDeviceBoardProps(
  board: GameFrameBoardProps,
  canFlip: () => boolean = () => false
): GameFrameBoardProps {
  const session = useSpaceSessionStatus();
  const view = useBoardView();
  if (!session) return board;
  const canSendLive = () => !(session.liveReadOnly ?? session.readOnly);
  const simulation = createMemo<GameSimulationControls | undefined>(() => {
    const controls = board.simulation;
    if (!controls) return undefined;
    if (canSendLive())
      return {
        ...controls,
        onInput: (side, input) => {
          if (canSendLive()) controls.onInput(side, input);
        },
        ...(controls.claim && {
          claim: () => {
            if (canSendLive()) controls.claim?.();
          },
        }),
      };
    return {
      paused: controls.paused,
      stale: controls.stale,
      sides: [],
      onInput: () => {},
      onRelease: controls.onRelease,
    };
  });
  useLiveBoardControls(() => (simulation()?.sides.length ?? 0) > 0);
  return mergeProps(board, {
    get orientation() {
      if (!canFlip() || !view?.flipped()) return board.orientation;
      return board.orientation === 'white'
        ? ('black' as const)
        : ('white' as const);
    },
    get interactive() {
      return !session.readOnly && board.interactive;
    },
    get simulation() {
      return simulation();
    },
    onAction: (action: string) => {
      if (!session.readOnly) board.onAction(action);
    },
  });
}

function useFrameBoardProps(
  model: GameSessionScreenModel,
  review: GameSessionReview,
  state: BoardState
): GameFrameBoardProps {
  const presentation = useGamePresentation();
  const names = useSeatNames(model);
  return mergeProps(
    frameBoardSimulationProps(model, review),
    frameBoardStateProps(state),
    frameBoardOwnProps(model, review),
    {
      get seats() {
        return frameBoardSeats(model, presentation, names);
      },
    }
  );
}

function reviewNavigation(
  review: GameSessionReview,
  enabled: Accessor<boolean>
) {
  return {
    get onBrowse() {
      if (!enabled()) return undefined;
      return browsePly(
        review.displayedPly(),
        review.game()?.moves.length ?? 0,
        review.seek
      );
    },
  };
}

export function useFrameBoard(
  model: GameSessionScreenModel,
  review: GameSessionReview,
  arrival: Accessor<GameArrival | null>,
  options: { suggested: Accessor<string | null>; reviewing: Accessor<boolean> }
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
  const props = useDeviceBoardProps(
    merge(
      useFrameBoardProps(model, review, {
        position,
        interactive,
        orientation,
        syncKey: reset,
        arrival,
        suggested: options.suggested,
        onAction: (action) => {
          void model.choose(gestureChoice(model, action)).catch(() => {
            cues.play('refused');
            setReset((value) => value + 1);
          });
        },
      }),
      reviewNavigation(
        review,
        () =>
          options.reviewing() && presentation(position()).directBoard === true
      )
    ),
    () => presentation(position()).canFlip
  );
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
      icon: action.icon,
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
  const device = useSpaceSessionStatus();
  return (
    <Show when={props.board.session()} keyed>
      {(session) => (
        <>
          <session.Board />
          <Show when={!device?.readOnly && session.controls} keyed>
            {(Controls) => <Controls />}
          </Show>
        </>
      )}
    </Show>
  );
}
