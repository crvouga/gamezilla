import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  BattleshipConfirmationSlot,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { COLUMN_LABELS, ROW_LABELS } from './battleship-copy';
import { useBoardAids } from './battleship-preferences';

function WholeWaters(props: {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships?: readonly BattleshipShipOverlayItem[] | undefined;
  activeCell?: string | null | undefined;
  roster?: JSX.Element;
  confirmation?: JSX.Element;
  aim: boolean;
  cancelAim?: (() => void) | undefined;
  onAim: (cell: string) => void;
  legend?: JSX.Element;
  finished?: boolean | undefined;
}): JSX.Element {
  const aids = useBoardAids();
  return (
    <StackVertical gap="xs" width="full">
      <BattleshipWholeBoard finished={props.finished}>
        <VisuallyHidden>
          {props.aim ? t`Choose a cell` : t`Shots so far`}
          {props.legend}
        </VisuallyHidden>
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
          coordinates={aids().coordinates}
          guides={aids().guides}
          cells={props.cells}
          cancelAim={props.cancelAim}
          onActivate={props.aim ? props.onAim : undefined}
        />
        {props.roster}
        {props.confirmation}
      </BattleshipWholeBoard>
    </StackVertical>
  );
}

export type BattleshipTargetGridProps = {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships?: readonly BattleshipShipOverlayItem[] | undefined;
  activeCell?: string | null | undefined;
  roster?: JSX.Element;
  cancelAim?: (() => void) | undefined;
  onAim: (cell: string) => void;
  /**
   * The viewer only looks: a watcher, or a player whose turn it is not.
   * A shot being sent is still the viewer's aim, not an inspection.
   * Omitted, it follows the cells: inspecting when none can be aimed at.
   */
  inspect?: boolean;
  /** The key to the marks, read by assistive technology only. */
  legend?: JSX.Element;
  /** The game is over: the board leaves room for the result above it. */
  finished?: boolean | undefined;
  /** Fire and its instruction, under the cells. */
  confirmation?: (region: () => string) => JSX.Element;
  /** Keep the confirmation row's height on whole boards for seated players. */
  reserveConfirmation?: boolean | undefined;
};

/**
 * The rival's waters. Every viewport aims directly at the whole 10×10 board
 * with tap-to-aim and Fire confirmation, plus pinch-zoom when desired.
 */
export function BattleshipTargetGrid(
  props: BattleshipTargetGridProps
): JSX.Element {
  const cells = createMemo(() => props.cells);
  const canAim = createMemo(() =>
    props.inspect === undefined
      ? cells().some((cell) => cell.enabled)
      : !props.inspect
  );
  return (
    <StackVertical gap="xs" width="full">
      <WholeWaters
        label={props.label}
        testId={props.testId}
        cells={cells()}
        ships={props.ships}
        activeCell={props.activeCell}
        roster={props.roster}
        confirmation={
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
        cancelAim={props.cancelAim}
        onAim={props.onAim}
        legend={props.legend}
        finished={props.finished}
      />
    </StackVertical>
  );
}
