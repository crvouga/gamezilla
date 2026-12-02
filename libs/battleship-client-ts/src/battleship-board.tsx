import { parseFleet } from '@libs/battleship-shared-ts/battleship-fleet';
import {
  BATTLESHIP_PREFIX,
  decodeBattleshipPosition,
  otherSide,
  readBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import {
  BattleshipTargetHeader,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import {
  CellGridBoard,
  type CellGridCell,
  CellGridLegend,
  type CellGridLegendItem,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { useGameBoardPreview } from '@pkgs/game-ui-client-ts/game-board-stage';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type GameSide,
  requireTwoPlayerSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { PairedPanels } from '@pkgs/ui-root-client-ts/paired-panels';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { COLUMN_LABELS, GLYPHS, ROW_LABELS, sideName } from './battleship-copy';
import {
  createShotGrid,
  fleetGridCells,
  shotGridCells,
} from './battleship-grid-cells';

import { BattleshipTargetGrid } from './battleship-target-grid';

type BoardView = 'own' | 'target';

function BoardPanel(props: {
  label: string;
  testId: string;
  view: BoardView;
  cells: readonly CellGridCell[];
  legend: JSX.Element;
  heading: string | null;
  finished: boolean;
  onFire?: (cell: string) => void;
}): JSX.Element {
  return (
    <StackVertical gap="xs" align="center" width="full">
      <Show when={props.heading} fallback={props.legend}>
        {(heading) => (
          <BattleshipTargetHeader>
            <P variant="caption">{heading()}</P>
            {props.legend}
          </BattleshipTargetHeader>
        )}
      </Show>
      <BattleshipWholeBoard finished={props.finished}>
        <BattleshipNavigableGrid
          fitLabel={t`Fit board`}
          battleshipSurface={props.heading === null ? 'fleet' : 'target'}
          fill
          label={props.label}
          testId={`${props.testId}-${props.view}-grid`}
          cellTestId={(cell) => `${props.testId}-${props.view}-${cell}`}
          columnLabels={COLUMN_LABELS}
          rowLabels={ROW_LABELS}
          cells={props.cells}
          onActivate={props.onFire}
        />
      </BattleshipWholeBoard>
    </StackVertical>
  );
}
function marks(ships: boolean): readonly CellGridLegendItem[] {
  const shots: readonly CellGridLegendItem[] = [
    { glyph: '○', tone: 'quiet', label: t`Miss` },
    { glyph: GLYPHS.hit, tone: 'alert', label: t`Hit` },
    { glyph: GLYPHS.sunk, tone: 'critical', outlined: true, label: t`Sunk` },
  ];
  return ships
    ? [{ glyph: GLYPHS.ship, tone: 'occupied', label: t`Ship` }, ...shots]
    : shots;
}

function createAim(props: GameBoardProps) {
  const position = createMemo(() => props.position);
  const syncKey = createMemo(() => props.syncKey);
  const [aiming, setAiming] = createSignal<string | null>(() => {
    position();
    syncKey();
    return null;
  });
  return {
    aiming,
    fire: (cell: string): void => {
      setAiming(cell);
      props.onAction(cell);
    },
  };
}

function panelLabels(
  viewer: GameSide | null,
  orientation: GameSide
): Record<BoardView, string> {
  if (viewer !== null) return { own: t`Your fleet`, target: t`Targeting` };
  const own = sideName(orientation);
  const target = sideName(otherSide(requireTwoPlayerSide(orientation)));
  return { own: t`${own} waters`, target: t`${target} waters` };
}

function BattleshipPreviewWaters(props: GameBoardProps): JSX.Element {
  const cells = createMemo(() =>
    shotGridCells({
      shots: (
        readBattleshipPosition(props.position) ??
        decodeBattleshipPosition(BATTLESHIP_PREFIX)
      ).shots[otherSide(requireTwoPlayerSide(props.orientation))],
      interactive: false,
      aiming: null,
    })
  );
  return (
    <CellGridBoard
      battleshipSurface="target"
      fill
      label={t`${sideName(props.orientation)} waters`}
      testId={props.testId}
      cellTestId={(cell) => `${props.testId}-${cell}`}
      columnLabels={COLUMN_LABELS}
      rowLabels={ROW_LABELS}
      cells={cells()}
    />
  );
}

/**
 * Two boards: the viewer's own waters (their fleet, from their own setup
 * only, and the shots fired at it) and the rival's (only the public shots).
 * A watcher sees both as public shot boards, named by side. As a preview
 * (`useGameBoardPreview`) it is one side's waters alone.
 */
export function BattleshipBoard(props: GameBoardProps): JSX.Element {
  const preview = useGameBoardPreview();
  return (
    <Show when={preview()} fallback={<BattleshipPlayBoard {...props} />}>
      <BattleshipPreviewWaters {...props} />
    </Show>
  );
}

function markAim(
  cells: readonly CellGridCell[],
  target: string | null
): readonly CellGridCell[] {
  if (target === null) return cells;
  return cells.map((cell) =>
    cell.id === target
      ? { ...cell, emphasis: 'preview', glyph: GLYPHS.aiming }
      : cell
  );
}

function createPlayState(props: GameBoardProps) {
  const battle = createMemo(
    () =>
      readBattleshipPosition(props.position) ??
      decodeBattleshipPosition(BATTLESHIP_PREFIX)
  );
  const fleet = createMemo(() =>
    props.setup === null ? null : parseFleet(props.setup)
  );
  const viewer = () => (props.setup === null ? null : props.orientation);
  const interactive = () => props.interactive && battle().winner === null;
  const aim = createAim(props);
  const position = createMemo(() => props.position);
  const syncKey = createMemo(() => props.syncKey);
  const [selected, setSelected] = createSignal<string | null>(() => {
    position();
    syncKey();
    return null;
  });
  const [view, setView] = createSignal<BoardView>('own');
  createEffect(
    () => interactive() || battle().winner === props.orientation,
    (targeting) => {
      if (targeting) setView('target');
    }
  );
  const labels = createMemo(() => panelLabels(viewer(), props.orientation));
  return {
    battle,
    fleet,
    viewer,
    interactive,
    aim,
    selected,
    setSelected,
    view,
    setView,
    labels,
  };
}

type PlayState = ReturnType<typeof createPlayState>;

function createPlayCells(props: GameBoardProps, state: PlayState) {
  const rival = () => otherSide(requireTwoPlayerSide(props.orientation));
  const incoming = () => state.battle().shots[rival()];
  const outgoing = () =>
    state.battle().shots[requireTwoPlayerSide(props.orientation)];
  const ownCells = createShotGrid(() => {
    const mine = state.fleet();
    return mine === null
      ? shotGridCells({ shots: incoming(), interactive: false, aiming: null })
      : fleetGridCells(mine, incoming());
  });
  const targetCells = createShotGrid(() =>
    shotGridCells({
      shots: outgoing(),
      interactive: state.interactive() && state.aim.aiming() === null,
      aiming: state.aim.aiming(),
    })
  );
  const aimCells = createMemo(() =>
    markAim(
      targetCells(),
      state.aim.aiming() === null ? state.selected() : null
    )
  );
  const confirming = () =>
    (state.interactive() || state.aim.aiming() !== null) &&
    state.view() === 'target';
  return { ownCells, aimCells, confirming };
}

function playConfirmation(
  props: GameBoardProps,
  state: PlayState,
  confirming: () => boolean
) {
  return (region: () => string): JSX.Element => (
    <Show when={confirming()}>
      <ShotConfirmation
        region={region()}
        selected={state.selected()}
        pending={state.aim.aiming() !== null}
        testId={props.testId}
        onCancel={() => state.setSelected(null)}
        onFire={(cell) => {
          if (state.interactive() && state.aim.aiming() === null)
            state.aim.fire(cell);
        }}
      />
    </Show>
  );
}

function BattleshipPlayBoard(props: GameBoardProps): JSX.Element {
  const state = createPlayState(props);
  const cells = createPlayCells(props, state);
  return (
    <StackVertical gap="xs" testId={props.testId}>
      <BattlePanels
        testId={props.testId}
        labels={state.labels()}
        view={state.view()}
        onView={state.setView}
        own={cells.ownCells()}
        target={cells.aimCells()}
        onAim={state.setSelected}
        ships={state.viewer() !== null}
        inspect={!state.interactive() && state.aim.aiming() === null}
        finished={state.battle().winner !== null}
        confirmation={playConfirmation(props, state, cells.confirming)}
      />
    </StackVertical>
  );
}

function ShotConfirmation(props: {
  region: string;
  selected: string | null;
  pending: boolean;
  testId: string;
  onFire: (cell: string) => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <StackHorizontal
      gap="sm"
      align="center"
      testId={`${props.testId}-confirmation`}
    >
      <Show when={props.selected !== null && !props.pending}>
        <Button
          title={t`Cancel aim`}
          intent="neutral"
          variant="ghost"
          onClick={props.onCancel}
          dataSet={{ testid: `${props.testId}-cancel-aim` }}
        />
      </Show>
      <Button
        flex={1}
        disabled={props.selected === null || props.pending}
        loading={props.pending}
        loadingLabel={t`Firing at ${props.selected?.toUpperCase() ?? ''}`}
        onClick={() => {
          if (props.selected !== null && !props.pending)
            props.onFire(props.selected);
        }}
        dataSet={{ testid: `${props.testId}-fire` }}
        title={
          props.selected === null
            ? props.region === ''
              ? t`Choose a cell`
              : t`Choose a cell in ${props.region}`
            : t`Fire at ${props.selected.toUpperCase()}`
        }
      />
    </StackHorizontal>
  );
}

type BattlePanelProps = {
  testId: string;
  labels: Record<BoardView, string>;
  view: BoardView;
  onView: (view: BoardView) => void;
  own: readonly CellGridCell[];
  target: readonly CellGridCell[];
  onAim: (cell: string) => void;
  ships: boolean;
  inspect: boolean;
  finished: boolean;
  confirmation: (region: () => string) => JSX.Element;
};

function OwnPanel(props: BattlePanelProps): JSX.Element {
  return (
    <BoardPanel
      label={props.labels.own}
      testId={props.testId}
      view="own"
      cells={props.own}
      heading={props.ships ? null : t`Shots so far`}
      finished={props.finished}
      legend={
        <CellGridLegend
          label={t`Key`}
          items={marks(props.ships)}
          testId={`${props.testId}-own-key`}
        />
      }
    />
  );
}

function TargetPanel(props: BattlePanelProps): JSX.Element {
  return (
    <BattleshipTargetGrid
      label={props.labels.target}
      testId={props.testId}
      cells={props.target}
      onAim={props.onAim}
      inspect={props.inspect}
      finished={props.finished}
      legend={
        <CellGridLegend
          label={t`Key`}
          items={marks(false)}
          testId={`${props.testId}-target-key`}
        />
      }
      confirmation={props.confirmation}
    />
  );
}

function BattlePanels(props: BattlePanelProps): JSX.Element {
  return (
    <PairedPanels
      label={t`Boards`}
      testId={`${props.testId}-view`}
      keys={['own', 'target']}
      labels={props.labels}
      selected={props.view}
      onSelect={props.onView}
      titled
      switchPlacement="below"
      first={<OwnPanel {...props} />}
      second={<TargetPanel {...props} />}
    />
  );
}
