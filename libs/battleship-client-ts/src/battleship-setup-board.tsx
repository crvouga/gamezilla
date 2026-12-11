import { isShipId, SHIPS } from '@libs/battleship-shared-ts/battleship-board';
import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import {
  type BattleshipDockShip,
  BattleshipShipDock,
} from '@pkgs/game-board-ui-client-ts/battleship-ship-dock';
import { useGameAmbience } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameSetupBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { RefreshCwIcon, Trash2Icon } from '@pkgs/ui-root-client-ts/icons';
import { createMediaQuery } from '@pkgs/ui-root-client-ts/media-query';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createSignal, createUniqueId, Show, untrack } from 'solid-js';
import {
  COLUMN_LABELS,
  orientationName,
  ROW_LABELS,
  shipName,
} from './battleship-copy';
import type { Draft } from './battleship-draft';
import {
  createSetupController,
  type SetupController,
} from './battleship-setup-controller';
import { SetupPrecision } from './battleship-setup-precision';

function dockShips(
  draft: Draft,
  testId: string
): readonly BattleshipDockShip[] {
  return SHIPS.map(({ id, length }) => {
    const placed = draft.get(id);
    const bow = placed?.bow.toUpperCase() ?? '';
    const direction =
      placed === undefined ? '' : orientationName(placed.orientation);
    return {
      id,
      name: shipName(id),
      detail:
        placed === undefined ? t`${length} cells` : t`${bow}, ${direction}`,
      placed: placed !== undefined,
      testId: `${testId}-ship-${id}`,
    };
  });
}

type CommandProps = {
  setup: SetupController;
  testId: string;
};

function rotateTitle(setup: SetupController): string {
  const direction = orientationName(setup.orientation() === 'h' ? 'v' : 'h');
  return t`Rotate ${direction}`;
}

function removable(setup: SetupController): boolean {
  const ship = setup.selected();
  return ship !== null && setup.draft().has(ship);
}

function RemoveCommand(props: CommandProps): JSX.Element {
  return (
    <Show when={removable(props.setup)}>
      <IconButton
        label={t`Remove`}
        size="lg"
        background="surfaceElevated"
        onClick={props.setup.remove}
        dataSet={{ testid: `${props.testId}-remove` }}
      >
        <Trash2Icon size="md" />
      </IconButton>
    </Show>
  );
}

function WideCommands(props: CommandProps): JSX.Element {
  return (
    <StackHorizontal gap="sm" align="center">
      <StackVertical grow>
        <Button
          title={rotateTitle(props.setup)}
          icon={RefreshCwIcon}
          intent="neutral"
          variant="outline"
          size="md"
          disabled={props.setup.selected() === null}
          onClick={props.setup.rotate}
          dataSet={{
            testid: `${props.testId}-rotate`,
            orientation: props.setup.orientation(),
          }}
        />
      </StackVertical>
      <RemoveCommand {...props} />
    </StackHorizontal>
  );
}

function IconCommands(props: CommandProps): JSX.Element {
  return (
    <StackHorizontal gap="xs">
      <IconButton
        label={rotateTitle(props.setup)}
        size="lg"
        background="surfaceElevated"
        disabled={props.setup.selected() === null}
        onClick={props.setup.rotate}
        dataSet={{
          testid: `${props.testId}-rotate`,
          orientation: props.setup.orientation(),
        }}
      >
        <RefreshCwIcon size="md" />
      </IconButton>
      <RemoveCommand {...props} />
    </StackHorizontal>
  );
}

function SetupCommands(
  props: CommandProps & { locked: boolean; enlarged: boolean }
): JSX.Element {
  return (
    <Show when={!props.locked}>
      <Show when={props.enlarged} fallback={<WideCommands {...props} />}>
        <IconCommands {...props} />
      </Show>
    </Show>
  );
}

function SetupFeedback(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
}): JSX.Element {
  return (
    <Show when={!props.locked}>
      <Show
        when={props.setup.refusal()}
        fallback={
          <P variant="caption" testId={`${props.testId}-guidance`}>
            {props.setup.instruction().text}{' '}
            <VisuallyHidden>{props.setup.instruction().hint}</VisuallyHidden>
          </P>
        }
      >
        {(reason) => (
          <P
            variant="caption"
            tone="destructive"
            role="alert"
            testId={`${props.testId}-refusal`}
          >
            {reason()}{' '}
            <VisuallyHidden>
              {t`Choose another bow cell or rotate, then try again.`}
            </VisuallyHidden>
          </P>
        )}
      </Show>
    </Show>
  );
}

function SetupProgress(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
  statusId: string;
}): JSX.Element {
  return (
    <Show when={!props.locked}>
      <P
        id={props.statusId}
        variant="label"
        role="status"
        aria-live="polite"
        testId={`${props.testId}-progress`}
      >
        {props.setup.status()}
      </P>
    </Show>
  );
}

function SetupChoices(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
}): JSX.Element {
  return (
    <BattleshipShipDock
      label={t`Ships`}
      ships={dockShips(props.setup.draft(), props.testId)}
      value={props.setup.selected() ?? ''}
      onChange={(value) => {
        if (isShipId(value)) props.setup.choose(value);
      }}
      disabled={props.locked}
    />
  );
}

function SetupOverview(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
  enlarged: boolean;
  statusId: string;
}): JSX.Element {
  return (
    <BattleshipNavigableGrid
      fitLabel={t`Fit board`}
      passive={props.enlarged}
      fill={!props.enlarged}
      pickup={props.setup.pickup}
      battleshipSurface="fleet"
      battleshipShips={props.setup.ships()}
      label={t`Your waters`}
      testId={`${props.testId}-grid`}
      cellTestId={(cell) => `${props.testId}-cell-${cell}`}
      columnLabels={COLUMN_LABELS}
      rowLabels={ROW_LABELS}
      cells={props.setup.cells()}
      describedBy={props.locked ? undefined : props.statusId}
      cue="pick"
      onActivate={props.enlarged ? undefined : props.setup.place}
      onPreview={props.setup.preview}
      onCellKey={props.setup.rotateKey}
    />
  );
}

function createEnlargement(
  initialPlacement: 'responsive' | 'full' | 'enlarged' | undefined
) {
  const phone = createMediaQuery('(max-width: 639px)');
  return createSignal(
    untrack(
      () =>
        initialPlacement === 'enlarged' ||
        ((initialPlacement ?? 'responsive') === 'responsive' && phone())
    )
  );
}

function SetupLockedNotice(props: {
  locked: boolean;
  testId: string;
}): JSX.Element {
  return (
    <Show when={props.locked}>
      <Notice dataSet={{ testid: `${props.testId}-locked` }}>
        {t`Your fleet is locked in and can no longer change.`}
      </Notice>
    </Show>
  );
}

function SetupPrecisionWorkspace(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
  enlarged: boolean;
  onEnlargedChange: (open: boolean) => void;
  statusId: string;
}): JSX.Element {
  return (
    <SetupPrecision
      setup={props.setup}
      locked={props.locked}
      testId={props.testId}
      open={props.enlarged}
      onOpenChange={props.onEnlargedChange}
      progress={
        <SetupProgress
          setup={props.setup}
          locked={props.locked}
          testId={props.testId}
          statusId={props.statusId}
        />
      }
      choices={
        <SetupChoices
          setup={props.setup}
          locked={props.locked}
          testId={props.testId}
        />
      }
      commands={
        <SetupCommands
          setup={props.setup}
          locked={props.locked}
          testId={props.testId}
          enlarged={props.enlarged}
        />
      }
      feedback={
        <SetupFeedback
          setup={props.setup}
          locked={props.locked}
          testId={props.testId}
        />
      }
      overview={
        <SetupOverview
          setup={props.setup}
          testId={props.testId}
          locked={props.locked}
          enlarged={props.enlarged}
          statusId={props.statusId}
        />
      }
    />
  );
}

/**
 * Where a side arranges its hidden fleet: choose a ship, turn it, and press
 * the cell for its bow. A placement off the board or over another ship is
 * refused with the reason and leaves the fleet as it was. Its progress is
 * `<testId>-progress`: the screen hosting it keeps `<testId>-status` for
 * its own word on the setup.
 */
export function BattleshipSetupBoard(
  props: GameSetupBoardProps & {
    /** Responsive starts enlarged below 640px; an explicit choice lasts until unmount. */
    initialPlacement?: 'responsive' | 'full' | 'enlarged';
  }
): JSX.Element {
  const setup = createSetupController(props);
  useGameAmbience(() => (props.locked ? null : 'battleship-ocean'));
  const statusId = createUniqueId();
  const [enlarged, setEnlarged] = createEnlargement(props.initialPlacement);
  return (
    <StackVertical gap="sm" align="center" testId={props.testId}>
      <SetupLockedNotice locked={props.locked} testId={props.testId} />
      <SetupPrecisionWorkspace
        setup={setup}
        locked={props.locked}
        testId={props.testId}
        enlarged={enlarged()}
        onEnlargedChange={setEnlarged}
        statusId={statusId}
      />
    </StackVertical>
  );
}
