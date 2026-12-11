import {
  isShipId,
  SHIPS,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import { WarshipChoiceLabel } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  type GameChoice,
  GameChoiceGrid,
} from '@pkgs/game-ui-client-ts/game-choice-grid';
import { useGameAmbience } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameSetupBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { RefreshCwIcon, Trash2Icon } from '@pkgs/ui-root-client-ts/icons';
import { createMediaQuery } from '@pkgs/ui-root-client-ts/media-query';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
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

function shipChoices(draft: Draft, testId: string): readonly GameChoice[] {
  return SHIPS.map(({ id, length }) => {
    const placed = draft.get(id);
    const bow = placed?.bow.toUpperCase() ?? '';
    const direction =
      placed === undefined ? '' : orientationName(placed.orientation);
    return {
      value: id,
      title: <WarshipChoiceLabel ship={id} name={shipName(id)} />,
      detail:
        placed === undefined ? t`${length} cells` : t`${bow}, ${direction}`,
      dataSet: { testid: `${testId}-ship-${id}` },
    };
  });
}
function SetupCommands(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
}): JSX.Element {
  const selected = (): ShipId | null => props.setup.selected();
  const direction = () =>
    orientationName(props.setup.orientation() === 'h' ? 'v' : 'h');
  const placed = () => {
    const ship = selected();
    return ship !== null && props.setup.draft().has(ship);
  };
  return (
    <Show when={!props.locked}>
      <StackHorizontal gap="sm" wrap>
        <Button
          title={t`Rotate ${direction()}`}
          icon={RefreshCwIcon}
          intent="neutral"
          variant="outline"
          size="md"
          disabled={props.locked || selected() === null}
          onClick={props.setup.rotate}
          dataSet={{
            testid: `${props.testId}-rotate`,
            orientation: props.setup.orientation(),
          }}
        />
        <Show when={placed()}>
          <Button
            title={t`Remove`}
            icon={Trash2Icon}
            intent="neutral"
            variant="ghost"
            size="md"
            onClick={props.setup.remove}
            dataSet={{ testid: `${props.testId}-remove` }}
          />
        </Show>
      </StackHorizontal>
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
          <P variant="caption" holds={3} testId={`${props.testId}-guidance`}>
            {props.setup.instruction()}
          </P>
        }
      >
        {(reason) => (
          <P
            variant="caption"
            tone="destructive"
            role="alert"
            holds={3}
            testId={`${props.testId}-refusal`}
          >
            {reason()} {t`Choose another bow cell or rotate, then try again.`}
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
    <GameChoiceGrid
      label={t`Ships`}
      choices={shipChoices(props.setup.draft(), props.testId)}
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
    <StackVertical gap="md" padding="md" align="center" testId={props.testId}>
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
