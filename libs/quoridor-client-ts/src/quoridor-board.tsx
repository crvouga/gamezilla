import {
  decodeQuoridor,
  type Quoridor,
  quoridorCellName,
  quoridorMustPass,
  wallRefusal,
} from '@libs/quoridor-shared-ts/quoridor';
import { t } from '@lingui/core/macro';
import { CellGridBoard } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { QuoridorSurface } from '@pkgs/quoridor-board-client-ts/surface';
import type {
  GameFrameAction,
  GameFrameBoardSession,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { createScrollTarget } from '@pkgs/ui-root-client-ts/scroll';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  Show,
} from 'solid-js';
import type { QuoridorTool } from './quoridor-board-cells';
import {
  QuoridorBoardTools,
  QuoridorTargetPicker,
} from './quoridor-board-tools';
import {
  type BoardViewProps,
  createBoardSelection,
} from './quoridor-selection';
import { createQuoridorTransition } from './quoridor-transition';

const TOOLS: readonly QuoridorTool[] = ['move', 'h', 'v'];

function toolLabel(tool: QuoridorTool): string {
  if (tool === 'move') return t`Move pawn`;
  return tool === 'h' ? t`Horizontal wall` : t`Vertical wall`;
}

function PlayingSurface(
  props: BoardViewProps & {
    precise: boolean;
    selection: ReturnType<typeof createBoardSelection>;
  }
): JSX.Element {
  const cue = useUiCue();
  const game = () => props.state.game();
  const tool = () => props.state.tool();
  const transition = createQuoridorTransition(game);
  return (
    <QuoridorSurface
      revision={props.position}
      syncKey={props.syncKey}
      tool={tool()}
      direct={!props.precise}
      transition={transition().move}
      onWallPreview={props.selection.setDirectPreview}
      onWall={props.selection.chooseWall}
      onIllegalPawn={() => props.state.setRefusal(t`Move to a marked square.`)}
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
      zoomLabel={t`Magnify board`}
      fitLabel={t`Fit board`}
    >
      <CellGridBoard
        boardTheme="quoridor"
        fill
        label={t`Quoridor board, nine columns and nine rows`}
        describedBy={`${props.testId}-wall-status`}
        testId={props.testId}
        columnLabels={['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']}
        rowLabels={['9', '8', '7', '6', '5', '4', '3', '2', '1']}
        cells={props.selection.cells()}
        cellTestId={(cell) =>
          `${props.testId}-action-${cell}${tool() === 'move' ? '' : tool()}`
        }
        cue={tool() === 'move' ? 'none' : 'choose'}
        onActivate={props.selection.activate}
        onPreview={props.selection.setPreview}
        onCellKey={(key) => {
          if (key !== 'Escape') return false;
          props.selection.cancel();
          return true;
        }}
      />
    </QuoridorSurface>
  );
}

type ToolFocus = ReturnType<typeof createFocusTarget>;

type CoordinateControlsProps = BoardViewProps & {
  readonly selection: ReturnType<typeof createBoardSelection>;
  readonly precise: boolean;
  readonly toolFocus: ToolFocus;
  readonly onOpen: () => void;
  readonly onClose: () => void;
};

function CoordinateControls(props: CoordinateControlsProps): JSX.Element {
  return (
    <Show
      when={props.precise}
      fallback={
        <Button
          title={t`Coordinates`}
          variant="ghost"
          focusTarget={props.toolFocus.target}
          dataSet={{ testid: `${props.testId}-coordinates` }}
          onClick={props.onOpen}
        />
      }
    >
      <QuoridorBoardTools
        testId={props.testId}
        actions={props.state.actions()}
        focusTarget={props.toolFocus.target}
      />
      <QuoridorTargetPicker
        testId={props.testId}
        tool={props.state.tool()}
        cells={props.selection.cells()}
        selected={props.selection.selected()?.slice(0, 2) ?? null}
        onActivate={props.selection.activate}
        onClose={props.onClose}
      />
    </Show>
  );
}

type SelectedWallConfirmationProps = BoardViewProps & {
  readonly selection: ReturnType<typeof createBoardSelection>;
  readonly precise: boolean;
  readonly onRefocus: () => void;
};

function SelectedWallConfirmation(
  props: SelectedWallConfirmationProps
): JSX.Element {
  return (
    <Show when={props.selection.selected() !== null && props.interactive}>
      <WallConfirmation
        testId={props.testId}
        enabled={
          wallRefusal(props.state.game(), props.selection.selected() ?? '') ===
          null
        }
        reveal={props.precise}
        cancel={() => {
          props.selection.cancel();
          props.onRefocus();
        }}
        commit={() => {
          props.selection.commit();
          props.onRefocus();
        }}
      />
    </Show>
  );
}

function statusText(
  message: string,
  precise: boolean,
  tool: QuoridorTool
): string {
  if (message !== '') return message;
  return precise
    ? toolGuidance(tool)
    : t`Tap a marked square to move or a gap to place a wall.`;
}

function createToolRefocus(toolFocus: ToolFocus): () => void {
  const [refocus, setRefocus] = createSignal(false);
  createEffect(
    () => refocus() && toolFocus.mounted(),
    (ready) => {
      if (ready && toolFocus.focus({ preventScroll: true })) setRefocus(false);
    }
  );
  return () => setRefocus(true);
}

function createPreciseMode(
  props: BoardViewProps,
  selection: ReturnType<typeof createBoardSelection>,
  requestRefocus: () => void
) {
  const [precise, setPrecise] = createSignal(false);
  const open = () => {
    selection.cancel();
    setPrecise(true);
    requestRefocus();
  };
  const close = () => {
    selection.cancel();
    props.state.setTool('move');
    setPrecise(false);
    requestRefocus();
  };
  return { precise, open, close };
}

function QuoridorBoardView(props: BoardViewProps): JSX.Element {
  const game = (): Quoridor => props.state.game();
  const tool = (): QuoridorTool => props.state.tool();
  const selection = createBoardSelection(props);
  const toolFocus = createFocusTarget();
  const requestRefocus = createToolRefocus(toolFocus);
  const { precise, open, close } = createPreciseMode(
    props,
    selection,
    requestRefocus
  );
  return (
    <StackVertical gap="xs" dataSet={{ 'quoridor-mode': game().mode }}>
      <Show when={game().winner === null && quoridorMustPass(game())}>
        <QuoridorBoardTools
          testId={props.testId}
          actions={props.state.actions()}
        />
      </Show>
      <PlayingSurface {...props} selection={selection} precise={precise()} />
      <Show
        when={
          props.interactive &&
          game().winner === null &&
          !quoridorMustPass(game())
        }
      >
        <CoordinateControls
          {...props}
          selection={selection}
          precise={precise()}
          toolFocus={toolFocus}
          onOpen={open}
          onClose={close}
        />
      </Show>
      <SelectedWallConfirmation
        {...props}
        selection={selection}
        precise={precise()}
        onRefocus={requestRefocus}
      />
      <QuoridorRefusalToast
        testId={props.testId}
        reason={selection.refusal()}
      />
      <P
        id={`${props.testId}-wall-status`}
        role="status"
        dataSet={{ testid: `${props.testId}-wall-status` }}
      >
        {statusText(selection.message(), precise(), tool())}
      </P>
    </StackVertical>
  );
}

export function createQuoridorBoard(
  props: GameBoardProps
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
export function QuoridorBoard(props: GameBoardProps): JSX.Element {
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
      gap="sm"
      wrap
      scrollTarget={reveal.target}
      dataSet={{
        component: 'QuoridorWallConfirmation',
        'quoridor-confirmation': 'true',
      }}
    >
      <Button
        title={t`Place wall`}
        size="sm"
        disabled={!props.enabled}
        dataSet={{ testid: `${props.testId}-wall-commit` }}
        onClick={props.commit}
      />
      <Button
        title={t`Cancel`}
        size="sm"
        variant="outline"
        dataSet={{ testid: `${props.testId}-wall-cancel` }}
        onClick={props.cancel}
      />
    </StackHorizontal>
  );
}

function QuoridorRefusalToast(props: {
  testId: string;
  reason: string;
}): JSX.Element {
  return (
    <ToastStack placement="above-commands">
      <Show when={props.reason !== ''}>
        <Notice
          tone="warning"
          dataSet={{ testid: `${props.testId}-wall-refusal` }}
        >
          {props.reason}
        </Notice>
      </Show>
    </ToastStack>
  );
}

function toolGuidance(tool: QuoridorTool): string {
  if (tool === 'move') return t`Move to a marked square.`;
  return tool === 'h'
    ? t`Tap a square: preview a wall above it.`
    : t`Tap a square: preview a wall to its right.`;
}
