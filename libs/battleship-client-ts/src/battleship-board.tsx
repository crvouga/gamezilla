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
import { CheckIcon, XIcon } from '@pkgs/ui-root-client-ts/icons';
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
          cue="none"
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
  const [pending, setPending] = createSignal<{
    readonly cell: string;
    readonly position: string;
    readonly syncKey: number;
  } | null>(null);
  return {
    aiming: (): string | null => {
      const current = pending();
      return current !== null &&
        current.position === props.position &&
        current.syncKey === props.syncKey
        ? current.cell
        : null;
    },
    fire: (cell: string): void => {
      setPending({ cell, position: props.position, syncKey: props.syncKey });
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

function playBattle(position: GameBoardProps['position']) {
  return (
    readBattleshipPosition(position) ??
    decodeBattleshipPosition(BATTLESHIP_PREFIX)
  );
}

type PlayBattle = ReturnType<typeof playBattle>;

function createPlayTargeting(
  props: GameBoardProps,
  battle: () => PlayBattle,
  interactive: () => boolean
) {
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
  const confirming = () =>
    (interactive() || aim.aiming() !== null) && view() === 'target';
  return { aim, selected, setSelected, view, setView, confirming };
}

type PlayTargeting = ReturnType<typeof createPlayTargeting>;

function createPlayGrids(
  props: GameBoardProps,
  battle: () => PlayBattle,
  interactive: () => boolean,
  targeting: PlayTargeting
) {
  const fleet = createMemo(() =>
    props.setup === null ? null : parseFleet(props.setup)
  );
  const viewer = () => (props.setup === null ? null : props.orientation);
  const rival = () => otherSide(requireTwoPlayerSide(props.orientation));
  const incoming = () => battle().shots[rival()];
  const outgoing = () =>
    battle().shots[requireTwoPlayerSide(props.orientation)];
  const labels = createMemo(() => panelLabels(viewer(), props.orientation));
  const own = createShotGrid(() => {
    const mine = fleet();
    return mine === null
      ? shotGridCells({ shots: incoming(), interactive: false, aiming: null })
      : fleetGridCells(mine, incoming());
  });
  const targetCells = createShotGrid(() =>
    shotGridCells({
      shots: outgoing(),
      interactive: interactive() && targeting.aim.aiming() === null,
      aiming: targeting.aim.aiming(),
    })
  );
  const aimCells = createMemo(() =>
    markAim(
      targetCells(),
      targeting.aim.aiming() === null ? targeting.selected() : null
    )
  );
  return { labels, own, aimCells };
}

function BattleshipPlayBoard(props: GameBoardProps): JSX.Element {
  const battle = createMemo(() => playBattle(props.position));
  const interactive = () => props.interactive && battle().winner === null;
  const targeting = createPlayTargeting(props, battle, interactive);
  const grids = createPlayGrids(props, battle, interactive, targeting);
  return (
    <StackVertical gap="xs" testId={props.testId}>
      <BattlePanels
        testId={props.testId}
        labels={grids.labels()}
        view={targeting.view()}
        onView={targeting.setView}
        own={grids.own()}
        target={grids.aimCells()}
        onAim={targeting.setSelected}
        ships={props.setup !== null}
        inspect={!interactive() && targeting.aim.aiming() === null}
        finished={battle().winner !== null}
        confirmation={(region) => (
          <PlayConfirmation
            region={region}
            testId={props.testId}
            targeting={targeting}
            interactive={interactive}
          />
        )}
      />
    </StackVertical>
  );
}

function PlayConfirmation(props: {
  region: () => string;
  testId: string;
  targeting: PlayTargeting;
  interactive: () => boolean;
}): JSX.Element {
  return (
    <Show when={props.targeting.confirming()}>
      <ShotConfirmation
        region={props.region()}
        selected={props.targeting.selected()}
        pending={props.targeting.aim.aiming() !== null}
        testId={props.testId}
        onCancel={() => props.targeting.setSelected(null)}
        onFire={(cell) => {
          if (props.interactive() && props.targeting.aim.aiming() === null)
            props.targeting.aim.fire(cell);
        }}
      />
    </Show>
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
          icon={XIcon}
          intent="neutral"
          variant="ghost"
          onClick={props.onCancel}
          dataSet={{ testid: `${props.testId}-cancel-aim` }}
        />
      </Show>
      <Button
        flex={1}
        icon={CheckIcon}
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

function OwnBoardPanel(props: {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships: boolean;
  finished: boolean;
}): JSX.Element {
  return (
    <BoardPanel
      label={props.label}
      testId={props.testId}
      view="own"
      cells={props.cells}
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

function BattlePanels(props: {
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
}): JSX.Element {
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
      first={
        <OwnBoardPanel
          label={props.labels.own}
          testId={props.testId}
          cells={props.own}
          ships={props.ships}
          finished={props.finished}
        />
      }
      second={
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
      }
    />
  );
}
