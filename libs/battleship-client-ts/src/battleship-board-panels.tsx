import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import { MusicToggleButton } from '@pkgs/design-system-client-ts/sound-controls';
import {
  BattleshipFleetRoster,
  type FleetRosterShip,
} from '@pkgs/game-board-ui-client-ts/battleship-fleet-roster';
import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  BattleshipTargetHeader,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import {
  type CellGridCell,
  CellGridLegend,
  type CellGridLegendItem,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CheckIcon, XIcon } from '@pkgs/ui-root-client-ts/icons';
import { PairedPanels } from '@pkgs/ui-root-client-ts/paired-panels';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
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
  onFire?: (cell: string) => void;
}): JSX.Element {
  const aids = useBoardAids();
  return (
    <StackVertical gap="xs" align="center" width="full">
      <BattleshipWholeBoard finished={props.finished}>
        <Show when={props.heading} fallback={props.legend}>
          {(heading) => (
            <BattleshipTargetHeader>
              <P variant="caption">{heading()}</P>
              {props.legend}
            </BattleshipTargetHeader>
          )}
        </Show>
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

function QuickFire(props: {
  region: string;
  selected: string | null;
  pending: boolean;
  testId: string;
}): JSX.Element {
  return (
    <StackHorizontal
      gap="sm"
      align="center"
      testId={`${props.testId}-confirmation`}
    >
      <P variant="caption" testId={`${props.testId}-quick-fire`}>
        {props.pending
          ? t`Firing…`
          : props.region === ''
            ? t`Tap a cell to fire`
            : t`Tap a cell in ${props.region} to fire`}
      </P>
      <MusicToggleButton testId={props.testId} />
    </StackHorizontal>
  );
}

/** Fires or cancels a locked Battleship coordinate, paired with a quick music mute control. */
export function ShotConfirmation(props: {
  region: string;
  confirm: boolean;
  selected: string | null;
  pending: boolean;
  testId: string;
  onFire: (cell: string) => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <Show when={props.confirm} fallback={<QuickFire {...props} />}>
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
        <MusicToggleButton testId={props.testId} />
      </StackHorizontal>
    </Show>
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

/** Pairs the player's own fleet chart with the opposing targeting radar across viewports. */
export function BattlePanels(props: {
  testId: string;
  labels: Record<BoardView, string>;
  view: BoardView;
  onView: (view: BoardView) => void;
  own: readonly CellGridCell[];
  ownShips: readonly BattleshipShipOverlayItem[];
  ownRoster: readonly FleetRosterShip[];
  target: readonly CellGridCell[];
  targetShips: readonly BattleshipShipOverlayItem[];
  targetRoster: readonly FleetRosterShip[];
  activeTarget: string | null;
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
          onAim={props.onAim}
          inspect={props.inspect}
          finished={props.finished}
          reserveConfirmation={props.ships}
          confirmation={props.confirmation}
        />
      }
    />
  );
}
