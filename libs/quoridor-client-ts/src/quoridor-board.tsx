import {
  decodeQuoridor,
  type Quoridor,
  quoridorCellName,
  quoridorMustPass,
  wallRefusal,
} from '@libs/quoridor-shared-ts/quoridor';
import { QUORIDOR_SIDES } from '@libs/quoridor-shared-ts/quoridor-rules';
import { plural, t } from '@lingui/core/macro';
import { CellGridBoard } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import {
  type BoardZoom,
  createBoardZoom,
  QuoridorSurface,
} from '@pkgs/quoridor-board-client-ts/surface';
import {
  type WallOrientation,
  WallTray,
} from '@pkgs/quoridor-board-client-ts/wall-tray';
import type {
  GameFrameAction,
  GameFrameBoardSession,
} from '@pkgs/turn-game-shared-ts/game-frame';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import {
  LayoutGridIcon,
  Maximize2Icon,
  Minimize2Icon,
  RotateCcwIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { createScrollTarget } from '@pkgs/ui-root-client-ts/scroll';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  Match,
  onSettled,
  Show,
  Switch,
} from 'solid-js';
import type { QuoridorTool } from './quoridor-board-cells';
import {
  QuoridorBoardTools,
  QuoridorTargetPicker,
} from './quoridor-board-tools';
import {
  quoridorAnimateMoves,
  quoridorCoordinates,
  quoridorLegalMoves,
} from './quoridor-preferences';
import { createRoutes, RouteControls } from './quoridor-routes';
import {
  type BoardViewProps,
  createBoardSelection,
  type QuoridorProps,
} from './quoridor-selection';
import { createQuoridorTransition } from './quoridor-transition';

const TOOLS: readonly QuoridorTool[] = ['move', 'h', 'v'];
const COLUMN_LABELS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] as const;
const ROW_LABELS = ['9', '8', '7', '6', '5', '4', '3', '2', '1'] as const;
const NO_LABELS = Array.from({ length: 9 }, () => '');

function toolLabel(tool: QuoridorTool): string {
  if (tool === 'move') return t`Move pawn`;
  return tool === 'h' ? t`Horizontal wall` : t`Vertical wall`;
}

function moveGuidance(marked: boolean): string {
  return marked
    ? t`Move to a marked square.`
    : t`Move to a square your pawn can reach.`;
}

function createWallKey(props: {
  selection: ReturnType<typeof createBoardSelection>;
}) {
  const cue = useUiCue();
  return (key: string) => {
    if (key.toLowerCase() === 'r' && props.selection.selected()) {
      cue('choose');
      props.selection.rotate();
      return true;
    }
    if (key === 'Backspace' && props.selection.canUndo()) {
      cue('cancel');
      props.selection.undo();
      return true;
    }
    if (key !== 'Escape') return false;
    props.selection.cancel();
    return true;
  };
}

type SurfaceProps = BoardViewProps & {
  routes: ReturnType<typeof createRoutes>;
  precise: boolean;
  selection: ReturnType<typeof createBoardSelection>;
  zoom: BoardZoom;
};
function PlayingSurface(props: SurfaceProps): JSX.Element {
  const cue = useUiCue();
  const game = () => props.state.game();
  const tool = () => props.state.tool();
  const wallKey = createWallKey(props);
  const transition = createQuoridorTransition(
    game,
    () => props.training !== undefined
  );
  const coordinates = quoridorCoordinates.use();
  const animate = quoridorAnimateMoves.use();
  const legalMoves = quoridorLegalMoves.use();
  return (
    <QuoridorSurface
      revision={props.position}
      syncKey={props.syncKey}
      tool={tool()}
      direct={!props.precise}
      transition={animate() ? transition().move : null}
      onWallPreview={props.selection.setDirectPreview}
      onWall={props.selection.chooseWall}
      onIllegalPawn={() => props.state.setRefusal(moveGuidance(legalMoves()))}
      pawn={quoridorCellName(game().pawns[game().turn] ?? 0)}
      interactive={
        props.interactive && game().winner === null && !quoridorMustPass(game())
      }
      onPreview={props.selection.setPreview}
      onDrop={(cell) => {
        if (tool() !== 'move') cue('choose');
        props.selection.activate(cell);
      }}
      onMagnify={() => cue('tick')}
      zoom={props.zoom}
    >
      <CellGridBoard
        boardTheme="quoridor"
        fill
        label={t`Quoridor board, nine columns and nine rows`}
        describedBy={`${props.testId}-wall-status`}
        testId={props.testId}
        columnLabels={coordinates() ? COLUMN_LABELS : NO_LABELS}
        rowLabels={coordinates() ? ROW_LABELS : NO_LABELS}
        cells={props.routes.cells()}
        cellTestId={(cell) =>
          `${props.testId}-action-${cell}${tool() === 'move' ? '' : tool()}`
        }
        cue={tool() === 'move' ? 'none' : 'choose'}
        onActivate={props.selection.activate}
        onPreview={props.selection.setPreview}
        onCellKey={wallKey}
      />
    </QuoridorSurface>
  );
}

function ZoomButton(props: { testId: string; zoom: BoardZoom }): JSX.Element {
  return (
    <IconButton
      size="lg"
      label={props.zoom.zoomed() ? t`Fit board` : t`Magnify board`}
      tooltip="default"
      cue="none"
      onClick={() => props.zoom.toggle()}
      dataSet={{ testid: `${props.testId}-zoom` }}
    >
      <Show when={props.zoom.zoomed()} fallback={<Maximize2Icon size="md" />}>
        <Minimize2Icon size="md" />
      </Show>
    </IconButton>
  );
}

type BoardControls = {
  board: BoardViewProps;
  selection: ReturnType<typeof createBoardSelection>;
  zoom: BoardZoom;
  setPrecise: (precise: boolean) => void;
  toolFocus: ReturnType<typeof createFocusTarget>;
  setRefocus: (refocus: boolean) => void;
};

function PreciseControls(props: BoardControls): JSX.Element {
  return (
    <>
      <QuoridorBoardTools
        testId={props.board.testId}
        actions={props.board.state.actions().map((action) => ({
          ...action,
          run: () => {
            if (action.id === 'mode-h' || action.id === 'mode-v')
              props.selection.orient(action.id === 'mode-h' ? 'h' : 'v');
            else action.run();
          },
        }))}
        focusTarget={props.toolFocus.target}
        lead={
          <Show
            when={props.selection.canUndo()}
            fallback={
              <ZoomButton testId={props.board.testId} zoom={props.zoom} />
            }
          >
            <UndoWall {...props} />
          </Show>
        }
      />
      <QuoridorTargetPicker
        testId={props.board.testId}
        tool={props.board.state.tool()}
        cells={props.selection.cells()}
        selected={props.selection.selected()?.slice(0, 2) ?? null}
        onActivate={props.selection.activate}
        onClose={() => {
          props.selection.cancel();
          props.board.state.setTool('move');
          props.setPrecise(false);
          props.setRefocus(true);
        }}
      />
    </>
  );
}

function BoardWallTray(props: BoardControls): JSX.Element {
  const cue = useUiCue();
  const game = (): Quoridor => props.board.state.game();
  const enabled = (): boolean => playable(props.board);
  const holder = (): number =>
    enabled()
      ? game().turn
      : Math.max(0, QUORIDOR_SIDES.indexOf(props.board.orientation));
  const remaining = (): number => game().remaining[holder()] ?? 0;
  const pick = (orientation: WallOrientation): void => {
    const lifted = props.board.state.tool() === orientation;
    cue(lifted ? 'cancel' : 'choose');
    if (lifted) props.selection.cancel();
    props.selection.orient(lifted ? 'move' : orientation);
  };
  return (
    <WallTray
      testId={props.board.testId}
      label={
        enabled()
          ? plural(remaining(), {
              one: 'Wall box, # wall left. Drag a wall onto the board.',
              other: 'Wall box, # walls left. Drag a wall onto the board.',
            })
          : plural(remaining(), {
              one: 'Wall box, # wall left.',
              other: 'Wall box, # walls left.',
            })
      }
      remaining={remaining()}
      enabled={enabled() && remaining() > 0}
      pieces={[
        {
          orientation: 'h',
          label: toolLabel('h'),
          pressed: props.board.state.tool() === 'h',
        },
        {
          orientation: 'v',
          label: toolLabel('v'),
          pressed: props.board.state.tool() === 'v',
        },
      ]}
      onPick={pick}
      onWallPreview={props.selection.setDirectPreview}
      onWall={props.selection.chooseWall}
    />
  );
}

function CoordinatesButton(props: BoardControls): JSX.Element {
  return (
    <Pressable
      shape="round"
      padding="md"
      aria-label={t`Coordinates`}
      focusTarget={props.toolFocus.target}
      testId={`${props.board.testId}-coordinates`}
      disabled={!playable(props.board)}
      onPress={() => {
        props.selection.cancel();
        props.setPrecise(true);
        props.setRefocus(true);
      }}
    >
      <LayoutGridIcon size="md" />
    </Pressable>
  );
}

function UndoWall(props: BoardControls) {
  return (
    <IconButton
      label={t`Undo wall change`}
      size="lg"
      tooltip="default"
      dataSet={{ testid: `${props.board.testId}-wall-undo` }}
      onClick={props.selection.undo}
    >
      <UndoIcon size="md" />
    </IconButton>
  );
}

function TrayRow(props: BoardControls): JSX.Element {
  return (
    <StackHorizontal
      gap="sm"
      align="center"
      justify="between"
      dataSet={{ 'quoridor-tray-row': '' }}
    >
      <Show
        when={props.selection.canUndo()}
        fallback={<BoardWallTray {...props} />}
      >
        <StackHorizontal gap="xs">
          <UndoWall {...props} />
          <IconButton
            label={t`Rotate wall`}
            size="lg"
            tooltip="default"
            dataSet={{ testid: `${props.board.testId}-wall-rotate` }}
            onClick={props.selection.rotate}
          >
            <RotateCcwIcon size="md" />
          </IconButton>
        </StackHorizontal>
      </Show>
      <Show
        when={playable(props.board) && props.selection.selected() !== null}
        fallback={
          <StackHorizontal gap="xs" align="center">
            <CoordinatesButton {...props} />
            <ZoomButton testId={props.board.testId} zoom={props.zoom} />
          </StackHorizontal>
        }
      >
        <BoardWallConfirmation {...props} precise={false} />
      </Show>
    </StackHorizontal>
  );
}

function playable(board: BoardViewProps): boolean {
  const game = board.state.game();
  return board.interactive && game.winner === null && !quoridorMustPass(game);
}

function BoardFooter(props: BoardControls & { precise: boolean }): JSX.Element {
  const game = (): Quoridor => props.board.state.game();
  return (
    <Switch fallback={<TrayRow {...props} />}>
      <Match when={game().winner === null && quoridorMustPass(game())}>
        <QuoridorBoardTools
          testId={props.board.testId}
          actions={props.board.state.actions()}
        />
      </Match>
      <Match when={props.precise && playable(props.board)}>
        <PreciseControls {...props} />
        <Show when={props.selection.selected() !== null}>
          <BoardWallConfirmation {...props} precise />
        </Show>
      </Match>
    </Switch>
  );
}

function BoardWallConfirmation(
  props: BoardControls & { precise: boolean }
): JSX.Element {
  const selected = (): string => props.selection.selected() ?? '';
  return (
    <WallConfirmation
      testId={props.board.testId}
      enabled={wallRefusal(props.board.state.game(), selected()) === null}
      reveal={props.precise}
      cancel={() => {
        props.selection.cancel();
        props.setRefocus(true);
      }}
      commit={() => {
        props.selection.commit();
        props.setRefocus(true);
      }}
    />
  );
}

function BoardNotes(props: BoardControls & { precise: boolean }): JSX.Element {
  const legalMoves = quoridorLegalMoves.use();
  const refusal = (): string => props.selection.refusal();
  return (
    <StackVertical dataSet={{ 'quoridor-notes': '' }}>
      <VisuallyHidden
        id={`${props.board.testId}-wall-status`}
        role="status"
        testId={`${props.board.testId}-wall-status`}
      >
        {props.selection.message() ||
          (props.precise || props.board.state.tool() !== 'move'
            ? toolGuidance(props.board.state.tool(), legalMoves())
            : legalMoves()
              ? t`Tap a marked square to move, or drag a wall from the box into a gap.`
              : t`Tap a square to move, or drag a wall from the box into a gap.`)}
      </VisuallyHidden>
      <Show when={refusal() !== ''}>
        <P variant="footnote" tone="destructive" align="center" aria-hidden>
          {refusal()}
        </P>
      </Show>
    </StackVertical>
  );
}

function QuoridorBoardView(props: BoardViewProps): JSX.Element {
  const game = (): Quoridor => props.state.game();
  const selection = createBoardSelection(props);
  const zoom = createBoardZoom();
  const routes = createRoutes(props, selection);
  const [precise, setPrecise] = createSignal(false);
  const toolFocus = createFocusTarget();
  const [refocus, setRefocus] = createSignal(false);
  createEffect(
    () => refocus() && toolFocus.mounted(),
    (ready) => {
      if (ready && toolFocus.focus({ preventScroll: true })) setRefocus(false);
    }
  );
  const controls: BoardControls = {
    board: props,
    selection,
    zoom,
    setPrecise,
    toolFocus,
    setRefocus,
  };
  return (
    <StackVertical gap="xs" dataSet={{ 'quoridor-mode': game().mode }}>
      <Show when={props.training}>
        <RouteControls
          board={props}
          routes={routes}
          selected={selection.selected() !== null}
        />
      </Show>
      <PlayingSurface
        routes={routes}
        {...props}
        selection={selection}
        precise={precise()}
        zoom={zoom}
      />
      <BoardFooter {...controls} precise={precise()} />
      <BoardNotes {...controls} precise={precise()} />
    </StackVertical>
  );
}

export function createQuoridorBoard(
  props: QuoridorProps
): GameFrameBoardSession<JSX.Element> {
  const game = createMemo(() => decodeQuoridor(props.position));
  const [tool, setTool] = createSignal((): QuoridorTool => {
    game();
    return 'move';
  });
  const [refusal, setRefusal] = createSignal(() => {
    game();
    return '';
  });
  const live = (): boolean => props.interactive && game().winner === null;
  const toolActions = (): readonly GameFrameAction[] =>
    TOOLS.map((each) => ({
      id: `mode-${each}`,
      label: toolLabel(each),
      icon: each === 'move' ? 'move' : each === 'h' ? 'wall-h' : 'wall-v',
      enabled:
        live() &&
        !quoridorMustPass(game()) &&
        (each === 'move' || (game().remaining[game().turn] ?? 0) > 0),
      pressed: tool() === each,
      run: () => {
        setTool(each);
        setRefusal('');
      },
    }));
  const pass = (): GameFrameAction => ({
    id: 'action-pass',
    label: t`No legal move or wall — pass turn`,
    icon: 'skip',
    emphasis: 'primary',
    enabled: props.interactive,
    run: () => props.onAction('pass'),
  });
  const state: BoardViewProps['state'] = {
    game,
    tool,
    refusal,
    setRefusal,
    setTool,
    actions: () => (quoridorMustPass(game()) ? [pass()] : toolActions()),
  };
  return {
    Board: () => <QuoridorBoardView {...props} state={state} />,
    actions: () => [],
  };
}

/** The board with its adjacent tools and precise coordinate picker. */
export function QuoridorBoard(props: QuoridorProps): JSX.Element {
  return createQuoridorBoard(props).Board();
}

function WallConfirmation(props: {
  testId: string;
  enabled: boolean;
  reveal: boolean;
  cancel: () => void;
  commit: () => void;
}): JSX.Element {
  const reveal = createScrollTarget();
  onSettled(() => {
    if (props.reveal)
      reveal.scrollIntoView({
        behavior: 'instant',
        block: 'nearest',
        scope: 'scroller',
      });
  });
  return (
    <StackHorizontal
      gap="xs"
      align="center"
      justify="end"
      scrollTarget={reveal.target}
      dataSet={{
        component: 'QuoridorWallConfirmation',
        'quoridor-confirmation': 'true',
      }}
    >
      <Button
        title={t`Cancel`}
        size="sm"
        variant="ghost"
        intent="neutral"
        dataSet={{ testid: `${props.testId}-wall-cancel` }}
        onClick={props.cancel}
      />
      <Button
        title={t`Place wall`}
        size="sm"
        disabled={!props.enabled}
        dataSet={{ testid: `${props.testId}-wall-commit` }}
        onClick={props.commit}
      />
    </StackHorizontal>
  );
}

function toolGuidance(tool: QuoridorTool, marked: boolean): string {
  if (tool === 'move') return moveGuidance(marked);
  return tool === 'h'
    ? t`Tap a square: preview a wall above it.`
    : t`Tap a square: preview a wall to its right.`;
}
