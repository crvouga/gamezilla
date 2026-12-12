import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import { BattleshipPlacementLayout } from '@pkgs/game-board-ui-client-ts/battleship-placement-layout';
import {
  BattleshipRegionOverview,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { Maximize2Icon, Minimize2Icon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
import { COLUMN_LABELS, ROW_LABELS } from './battleship-copy';
import type { SetupController } from './battleship-setup-controller';

function regionOptions() {
  return [
    {
      value: 'nw',
      label: 'A–E / 1–5',
    },
    {
      value: 'ne',
      label: 'F–J / 1–5',
    },
    {
      value: 'sw',
      label: 'A–E / 6–10',
    },
    {
      value: 'se',
      label: 'F–J / 6–10',
    },
  ];
}

function createRegion(setup: () => SetupController) {
  const [area, setArea] = createSignal('nw');
  const left = () => (area().endsWith('w') ? 0 : 5);
  const top = () => (area().startsWith('n') ? 0 : 5);
  const cells = createMemo(() =>
    setup()
      .cells()
      .filter(
        (_, index) =>
          index % 10 >= left() &&
          index % 10 < left() + 5 &&
          Math.floor(index / 10) >= top() &&
          Math.floor(index / 10) < top() + 5
      )
  );
  return { area, setArea, left, top, cells };
}

function regionLabel(area: string): string {
  return regionOptions().find((option) => option.value === area)?.label ?? '';
}

type PrecisionProps = {
  setup: SetupController;
  locked: boolean;
  testId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  overview: JSX.Element;
  /** The fleet's progress line; beside the board when it is not enlarged. */
  progress: JSX.Element;
  /** The ship choices, shown only beside the full board. */
  choices: JSX.Element;

  feedback: JSX.Element;
};

function SetupHeader(props: PrecisionProps): JSX.Element {
  const label = () => (props.open ? t`Show full board` : t`Enlarge board`);
  return (
    <StackHorizontal align="center" justify="between" gap="sm" width="full">
      <StackVertical grow>{props.progress}</StackVertical>
      <IconButton
        label={label()}
        size="lg"
        background="surfaceElevated"
        tooltipPlacement="bottom-end"
        onClick={() => props.onOpenChange(!props.open)}
        dataSet={{ testid: `${props.testId}-enlarge` }}
      >
        <Show when={props.open} fallback={<Maximize2Icon size="md" />}>
          <Minimize2Icon size="md" />
        </Show>
      </IconButton>
    </StackHorizontal>
  );
}

function FullBoard(props: PrecisionProps): JSX.Element {
  return (
    <BattleshipWholeBoard scrolls>
      <SetupHeader {...props} />
      {props.overview}
      <Show when={!props.locked}>
        {props.choices}
        {props.feedback}
      </Show>
    </BattleshipWholeBoard>
  );
}

type Region = ReturnType<typeof createRegion>;

function EnlargedGrid(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
  region: Region;
}): JSX.Element {
  return (
    <BattleshipNavigableGrid
      fitLabel={t`Fit board`}
      pickup={props.setup.pickup}
      onHold={props.setup.hold}
      battleshipSurface="fleet"
      battleshipShips={props.setup.ships()}
      gridOrigin={{ col: props.region.left(), row: props.region.top() }}
      label={
        props.locked ? t`Enlarged fleet inspection` : t`Enlarged bow placement`
      }
      testId={`${props.testId}-precision`}
      columnLabels={COLUMN_LABELS.slice(
        props.region.left(),
        props.region.left() + 5
      )}
      rowLabels={ROW_LABELS.slice(props.region.top(), props.region.top() + 5)}
      cells={props.region.cells()}
      cue="pick"
      onActivate={props.setup.activate}
      onPreview={props.setup.preview}
      onCellKey={props.setup.rotateKey}
    />
  );
}

function EnlargedBoard(
  props: PrecisionProps & { region: Region }
): JSX.Element {
  return (
    <BattleshipPlacementLayout
      header={<SetupHeader {...props} />}
      inspection={props.locked}
      overviewLabel={props.locked ? t`Inspect your fleet` : t`Choose region`}
      overview={
        <BattleshipRegionOverview
          overview={props.overview}
          placement
          label={t`Fleet overview`}
          region={['nw', 'ne', 'sw', 'se'].indexOf(props.region.area())}
          regions={regionOptions().map((option) => option.label)}
          onRegion={(index) =>
            props.region.setArea(['nw', 'ne', 'sw', 'se'][index] ?? 'nw')
          }
          testId={props.testId}
        />
      }
      feedback={props.feedback}
      controls={<Show when={!props.locked}>{props.choices}</Show>}
      region={
        <VisuallyHidden testId={`${props.testId}-region-heading`}>
          {props.locked
            ? t`Inspect ${regionLabel(props.region.area())}`
            : t`Place in ${regionLabel(props.region.area())}`}
        </VisuallyHidden>
      }
      working={
        <EnlargedGrid
          setup={props.setup}
          locked={props.locked}
          testId={props.testId}
          region={props.region}
        />
      }
    />
  );
}

/** The full board, or its magnified bow picker once enlarged. */
export function SetupPrecision(props: PrecisionProps): JSX.Element {
  const region = createRegion(() => props.setup);
  return (
    <Show when={props.open} fallback={<FullBoard {...props} />}>
      <EnlargedBoard {...props} region={region} />
    </Show>
  );
}
