import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  BattleshipConfirmationSlot,
  BattleshipRegionOverview,
  BattleshipTargetHeader,
  BattleshipTargetLayout,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import {
  CellGridBoard,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useThemeLayout } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
import { COLUMN_LABELS, ROW_LABELS } from './battleship-copy';

function regionDescriptions(cells: readonly CellGridCell[]): readonly string[] {
  const groups = Array.from({ length: 10 }, (): string[] => []);
  for (const cell of cells) {
    if (cell.tone === 'open' && cell.emphasis !== 'pending') continue;
    const column = cell.id.charCodeAt(0) - 'a'.charCodeAt(0);
    const row = Number(cell.id.slice(1)) - 1;
    const region = Math.floor(row / 2) * 2 + Math.floor(column / 5);
    groups[region]?.push(cell.label);
  }
  return groups.map((labels) =>
    labels.length === 0 ? t`No shots in this region` : labels.join('; ')
  );
}

const REGIONS = Array.from(
  { length: 10 },
  (_, n) =>
    `${n % 2 === 0 ? 'A' : 'F'}${Math.floor(n / 2) * 2 + 1}–${n % 2 === 0 ? 'E' : 'J'}${Math.floor(n / 2) * 2 + 2}`
);

function createRegionCells(
  all: () => readonly CellGridCell[],
  area: () => number
) {
  const colOffset = () => (area() % 2) * 5;
  const rowOffset = () => Math.floor(area() / 2) * 2;
  const columns = createMemo(() =>
    COLUMN_LABELS.slice(colOffset(), colOffset() + 5)
  );
  const rows = createMemo(() => ROW_LABELS.slice(rowOffset(), rowOffset() + 2));
  const cells = createMemo(() =>
    all().filter(
      (cell) =>
        columns().includes(cell.id[0]?.toUpperCase() ?? '') &&
        rows().includes(cell.id.slice(1))
    )
  );
  return { columns, rows, cells, colOffset, rowOffset };
}

type RegionCells = ReturnType<typeof createRegionCells>;

function WholeWaters(props: {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships?: readonly BattleshipShipOverlayItem[] | undefined;
  activeCell?: string | null | undefined;
  roster?: JSX.Element;
  confirmation?: JSX.Element;
  aim: boolean;
  onAim: (cell: string) => void;
  legend?: JSX.Element;
  finished?: boolean | undefined;
}): JSX.Element {
  return (
    <StackVertical gap="xs" width="full">
      <BattleshipWholeBoard finished={props.finished}>
        <BattleshipTargetHeader>
          <P variant="caption">
            {props.aim ? t`Choose a cell` : t`Shots so far`}
          </P>
          {props.legend}
        </BattleshipTargetHeader>
        <BattleshipNavigableGrid
          fitLabel={t`Fit board`}
          battleshipSurface="target"
          battleshipShips={props.ships}
          activeCell={props.activeCell}
          fill
          label={props.label}
          testId={`${props.testId}-target-grid`}
          cellTestId={(cell) => `${props.testId}-target-${cell}`}
          columnLabels={COLUMN_LABELS}
          rowLabels={ROW_LABELS}
          cells={props.cells}
          onActivate={props.aim ? props.onAim : undefined}
        />
        {props.roster}
        {props.confirmation}
      </BattleshipWholeBoard>
    </StackVertical>
  );
}

type TargetWorkbenchProps = {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships?: readonly BattleshipShipOverlayItem[] | undefined;
  activeCell?: string | null | undefined;
  legend?: JSX.Element;
  area: number;
  onRegion: (area: number) => void;
  descriptions: readonly string[];
  regionCells: RegionCells;
  onAim: (cell: string) => void;
};

function TargetWorkbench(props: TargetWorkbenchProps): JSX.Element {
  return (
    <BattleshipTargetLayout
      header={
        <>
          <P variant="caption">{t`Choose a region`}</P>
          {props.legend}
        </>
      }
      overview={
        <BattleshipRegionOverview
          region={props.area}
          regions={REGIONS}
          descriptions={props.descriptions}
          onRegion={props.onRegion}
          testId={props.testId}
          label={t`Choose a target region`}
          overview={
            <CellGridBoard
              battleshipSurface="target"
              battleshipShips={props.ships}
              activeCell={props.activeCell}
              fill
              label={props.label}
              testId={`${props.testId}-target-grid`}
              cellTestId={(cell) => `${props.testId}-target-${cell}`}
              columnLabels={COLUMN_LABELS}
              rowLabels={ROW_LABELS}
              cells={props.cells}
            />
          }
        />
      }
      controls={
        <StackVertical gap="xs" testId={`${props.testId}-target-tools`} />
      }
      working={
        <StackVertical gap="xs" align="center" width="full">
          <BattleshipNavigableGrid
            fitLabel={t`Fit board`}
            battleshipSurface="target"
            battleshipShips={props.ships}
            activeCell={props.activeCell}
            gridOrigin={{
              col: props.regionCells.colOffset(),
              row: props.regionCells.rowOffset(),
            }}
            label={t`Precise aim`}
            testId={`${props.testId}-aim-grid`}
            cellTestId={(cell) => `${props.testId}-aim-${cell}`}
            columnLabels={props.regionCells.columns()}
            rowLabels={props.regionCells.rows()}
            cells={props.regionCells.cells()}
            onActivate={props.onAim}
          />
        </StackVertical>
      }
    />
  );
}

type TargetSurfaceProps = Omit<TargetWorkbenchProps, 'onAim'> & {
  aim: boolean;
  roster?: JSX.Element;
  wholeConfirmation?: JSX.Element;
  onAim: (cell: string) => void;
  finished?: boolean | undefined;
  workbench: boolean;
};

function TargetSurface(props: TargetSurfaceProps): JSX.Element {
  return (
    <Show
      when={props.workbench}
      fallback={
        <WholeWaters
          label={props.label}
          testId={props.testId}
          cells={props.cells}
          ships={props.ships}
          activeCell={props.activeCell}
          roster={props.roster}
          confirmation={props.wholeConfirmation}
          aim={props.aim}
          onAim={props.onAim}
          legend={props.legend}
          finished={props.finished}
        />
      }
    >
      <TargetWorkbench
        label={props.label}
        testId={props.testId}
        cells={props.cells}
        ships={props.ships}
        activeCell={props.activeCell}
        legend={props.legend}
        area={props.area}
        onRegion={props.onRegion}
        descriptions={props.descriptions}
        regionCells={props.regionCells}
        onAim={props.onAim}
      />
    </Show>
  );
}

export type BattleshipTargetGridProps = {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships?: readonly BattleshipShipOverlayItem[] | undefined;
  activeCell?: string | null | undefined;
  roster?: JSX.Element;
  onAim: (cell: string) => void;
  /**
   * The viewer only looks: a watcher, or a player whose turn it is not.
   * A shot being sent is still the viewer's aim, not an inspection.
   * Omitted, it follows the cells: inspecting when none can be aimed at.
   */
  inspect?: boolean;
  /** The key to the marks, shown beside the region instruction. */
  legend?: JSX.Element;
  /** The game is over: the board leaves room for the result above it. */
  finished?: boolean | undefined;
  /** Fire and its instruction, under the cells; given the open region. */
  confirmation?: (region: () => string) => JSX.Element;
  /** Keep the confirmation row's height on whole boards while a match is active. */
  reserveConfirmation?: boolean | undefined;
};

/**
 * The rival's waters. Desktop and tablet aim at the whole board directly; a
 * compact phone keeps the whole field in view while ten coarse regions offer
 * precise two-row aiming. Inspecting, at any size, is the whole board.
 */
export function BattleshipTargetGrid(
  props: BattleshipTargetGridProps
): JSX.Element {
  const [area, setArea] = createSignal(0);
  const descriptions = createMemo(() => regionDescriptions(props.cells));
  const canAim = createMemo(() =>
    props.inspect === undefined
      ? props.cells.some((cell) => cell.enabled)
      : !props.inspect
  );
  const regionCells = createRegionCells(() => props.cells, area);
  const layout = useThemeLayout();
  const workbench = () => layout.breakpoint() === 'mobile' && canAim();
  return (
    <StackVertical
      gap="xs"
      width="full"
      paddingX={workbench() ? { base: 'lg', md: 'none' } : undefined}
      paddingBottom={workbench() ? 'sm' : undefined}
    >
      <TargetSurface
        label={props.label}
        testId={props.testId}
        cells={props.cells}
        ships={props.ships}
        activeCell={props.activeCell}
        roster={props.roster}
        wholeConfirmation={
          <Show
            when={props.reserveConfirmation === true}
            fallback={props.confirmation?.(() => '')}
          >
            <BattleshipConfirmationSlot>
              {props.confirmation?.(() => '')}
            </BattleshipConfirmationSlot>
          </Show>
        }
        aim={canAim()}
        onAim={props.onAim}
        legend={props.legend}
        finished={props.finished}
        workbench={workbench()}
        area={area()}
        onRegion={setArea}
        descriptions={descriptions()}
        regionCells={regionCells}
      />
      <Show when={workbench()}>
        {props.confirmation?.(() => REGIONS[area()] ?? '')}
      </Show>
    </StackVertical>
  );
}
