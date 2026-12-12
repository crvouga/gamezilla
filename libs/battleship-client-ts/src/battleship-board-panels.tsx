import type { BattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import {
  BattleshipFleetRoster,
  type FleetRosterShip,
} from '@pkgs/game-board-ui-client-ts/battleship-fleet-roster';
import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  BattleshipConfirmationSlot,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import {
  type CellGridCell,
  CellGridLegend,
  type CellGridLegendItem,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { BoardPlayerContext } from '@pkgs/game-ui-client-ts/game-board-stage';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { PairedPanels } from '@pkgs/ui-root-client-ts/paired-panels';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, SwapText } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createSignal,
  onSettled,
  Show,
  useContext,
} from 'solid-js';
import { COLUMN_LABELS, GLYPHS, ROW_LABELS } from './battleship-copy';
import { fleetSummaryLabel } from './battleship-fleet-art';
import { useBoardAids } from './battleship-preferences';
import { BattleshipTargetGrid } from './battleship-target-grid';

export type BoardView = 'own' | 'target';

function BoardPanel(props: {
  label: string;
  testId: string;
  view: BoardView;
  cells: readonly CellGridCell[];
  ships: readonly BattleshipShipOverlayItem[];
  roster?: JSX.Element;
  legend: JSX.Element;
  heading: string | null;
  finished: boolean;
  reserveConfirmation: boolean;
  onFire?: (cell: string) => void;
}): JSX.Element {
  const aids = useBoardAids();
  return (
    <StackVertical gap="xs" align="center" width="full">
      <BattleshipWholeBoard finished={props.finished}>
        <VisuallyHidden>
          {props.heading}
          {props.legend}
        </VisuallyHidden>
        <BattleshipNavigableGrid
          fitLabel={t`Fit board`}
          battleshipSurface={props.heading === null ? 'fleet' : 'target'}
          battleshipShips={props.ships}
          fill
          label={props.label}
          testId={`${props.testId}-${props.view}-grid`}
          cellTestId={(cell) => `${props.testId}-${props.view}-${cell}`}
          columnLabels={COLUMN_LABELS}
          rowLabels={ROW_LABELS}
          coordinates={aids().coordinates}
          guides={aids().guides}
          cells={props.cells}
          cue="none"
          onActivate={props.onFire}
        />
        {props.roster}
        <Show when={props.reserveConfirmation}>
          <BattleshipConfirmationSlot>{null}</BattleshipConfirmationSlot>
        </Show>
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

type LockOnStage = 'firing' | 'lock-on' | 'hint' | 'queued' | 'queue-hint';

type LockOnStatusProps = {
  locked: string | null;
  /** Fraction of the lock-on still left to cancel in, 1 down to 0. */
  remaining: number;
  firing: string | null;
  /** The rival is taking their turn: a tap queues the next shot. */
  queueing: boolean;
  queued: string | null;
  testId: string;
};

function lockOnStage(status: LockOnStatusProps): LockOnStage {
  if (status.firing !== null) return 'firing';
  if (status.locked !== null) return 'lock-on';
  if (status.queued !== null) return 'queued';
  return status.queueing ? 'queue-hint' : 'hint';
}

function lockOnText(status: LockOnStatusProps): string {
  const { firing, locked, queued } = status;
  if (firing !== null) return t`Firing at ${firing.toUpperCase()}…`;
  if (locked !== null)
    return t`Locking on ${locked.toUpperCase()}. Tap it again to cancel.`;
  if (queued !== null)
    return t`${queued.toUpperCase()} is queued for your turn. Tap it again to cancel.`;
  return status.queueing
    ? t`Tap a cell to queue your next shot`
    : t`Tap a cell to fire`;
}

const QUIET_STAGES = new Set<LockOnStage>(['hint', 'queue-hint']);

/**
 * The line under the radar: the cell locking on with a bar draining away
 * the time left to cancel it, then the shot on its way. On the rival's turn
 * it says which cell is queued. How to fire, or to queue, is there for
 * assistive technology only.
 */
export function LockOnStatus(props: LockOnStatusProps): JSX.Element {
  const stage = () => lockOnStage(props);
  return (
    <StackVertical
      gap="xs"
      align="center"
      justify="center"
      width="full"
      testId={`${props.testId}-confirmation`}
    >
      <Show
        when={!QUIET_STAGES.has(stage())}
        fallback={
          <VisuallyHidden
            role="status"
            aria-live="polite"
            aria-atomic
            testId={`${props.testId}-${stage()}`}
          >
            {lockOnText(props)}
          </VisuallyHidden>
        }
      >
        <P
          variant="caption"
          role="status"
          aria-live="polite"
          aria-atomic
          testId={`${props.testId}-${stage()}`}
        >
          <SwapText>{lockOnText(props)}</SwapText>
        </P>
      </Show>
      <Show when={stage() === 'lock-on'}>
        <ProgressBar
          progress={props.remaining}
          size="sm"
          accessibleLabel={t`Time left to cancel`}
          dataSet={{ testid: `${props.testId}-lock-on-countdown` }}
        />
      </Show>
    </StackVertical>
  );
}

function OwnBoardPanel(props: {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships: readonly BattleshipShipOverlayItem[];
  roster: readonly FleetRosterShip[];
  hasOwnFleet: boolean;
  finished: boolean;
}): JSX.Element {
  return (
    <BoardPanel
      label={props.label}
      testId={props.testId}
      view="own"
      cells={props.cells}
      ships={props.ships}
      heading={props.hasOwnFleet ? null : t`Shots so far`}
      finished={props.finished}
      reserveConfirmation={props.hasOwnFleet}
      legend={
        <CellGridLegend
          label={t`Key`}
          items={marks(props.hasOwnFleet)}
          testId={`${props.testId}-own-key`}
        />
      }
      roster={
        <BattleshipFleetRoster
          label={t`Your fleet status`}
          summary={fleetSummaryLabel(props.roster)}
          ships={props.roster}
          testId={`${props.testId}-own-roster`}
        />
      }
    />
  );
}

function TargetBoardPanel(props: {
  label: string;
  testId: string;
  cells: readonly CellGridCell[];
  ships: readonly BattleshipShipOverlayItem[];
  roster: readonly FleetRosterShip[];
  activeTarget: string | null;
  cancelAim?: (() => void) | undefined;
  onAim: (cell: string) => void;
  inspect: boolean;
  finished: boolean;
  reserveConfirmation?: boolean | undefined;
  confirmation: (region: () => string) => JSX.Element;
}): JSX.Element {
  return (
    <BattleshipTargetGrid
      label={props.label}
      testId={props.testId}
      cells={props.cells}
      ships={props.ships}
      activeCell={props.activeTarget}
      roster={
        <BattleshipFleetRoster
          label={t`Enemy fleet status`}
          summary={fleetSummaryLabel(props.roster)}
          ships={props.roster}
          testId={`${props.testId}-target-roster`}
        />
      }
      cancelAim={props.cancelAim}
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
      reserveConfirmation={props.reserveConfirmation}
    />
  );
}

type PanelProps = {
  testId: string;
  labels: Record<BoardView, string>;
  view: BoardView;
  externalSwitch: boolean;
  focused: boolean;
  onView: (view: BoardView) => void;
  own: readonly CellGridCell[];
  ownShips: readonly BattleshipShipOverlayItem[];
  ownRoster: readonly FleetRosterShip[];
  target: readonly CellGridCell[];
  targetShips: readonly BattleshipShipOverlayItem[];
  targetRoster: readonly FleetRosterShip[];
  activeTarget: string | null;
  cancelAim?: (() => void) | undefined;
  onAim: (cell: string) => void;
  ships: boolean;
  seated: boolean;
  inspect: boolean;
  finished: boolean;
  confirmation: (region: () => string) => JSX.Element;
};
export function BattlePanels(props: PanelProps): JSX.Element {
  return (
    <PairedPanels
      label={t`Boards`}
      testId={`${props.testId}-view`}
      keys={['own', 'target']}
      labels={props.labels}
      selected={props.view}
      externalSwitch={props.externalSwitch}
      focused={props.focused}
      onSelect={props.onView}
      titled
      sideBySide="wide"
      switchPlacement="below"
      first={
        <OwnBoardPanel
          label={props.labels.own}
          testId={props.testId}
          cells={props.own}
          ships={props.ownShips}
          roster={props.ownRoster}
          hasOwnFleet={props.ships}
          finished={props.finished}
        />
      }
      second={
        <TargetBoardPanel
          label={props.labels.target}
          testId={props.testId}
          cells={props.target}
          ships={props.targetShips}
          roster={props.targetRoster}
          activeTarget={props.activeTarget}
          cancelAim={props.cancelAim}
          onAim={props.onAim}
          inspect={props.inspect}
          finished={props.finished}
          reserveConfirmation={props.seated}
          confirmation={props.confirmation}
        />
      }
    />
  );
}

export function createView(
  props: GameBoardProps,
  battle: () => BattleshipPosition,
  interactive: () => boolean,
  cancel: () => void
) {
  const [view, setViewRaw] = createSignal<BoardView>('own');
  const setView = (next: BoardView): void => {
    if (next !== 'target') {
      cancel();
    }
    setViewRaw(next);
  };
  createEffect(
    () => interactive() || battle().winner === props.orientation,
    (targeting) => {
      if (targeting) setViewRaw('target');
    }
  );
  return { view, setView };
}

export function createPlayerFocus(
  props: GameBoardProps,
  targeting: ReturnType<typeof createView>
) {
  const host = useContext(BoardPlayerContext);
  const [selected, setSelected] = createSignal<string | null>(() => {
    void props.orientation;
    void props.interactive;
    return null;
  });
  const toggle = (side: string) => {
    const next = side === selected() ? null : side;
    setSelected(next);
    targeting.setView(
      next === null
        ? props.interactive
          ? 'target'
          : 'own'
        : next === props.orientation
          ? 'own'
          : 'target'
    );
  };
  onSettled(() => {
    host?.register({ selected, toggle });
    return () => host?.register(null);
  });
  return { external: !!host, selected };
}
