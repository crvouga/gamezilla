import {
  isShipId,
  SHIPS,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import { t } from '@lingui/core/macro';
import { BattleshipNavigableGrid } from '@pkgs/battleship-board-client-ts/navigable-grid';
import {
  type GameChoice,
  GameChoiceGrid,
} from '@pkgs/game-ui-client-ts/game-choice-grid';
import type { GameSetupBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { createMediaQuery } from '@pkgs/ui-root-client-ts/media-query';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import {
  createSignal,
  createUniqueId,
  Show,
  type Signal,
  untrack,
} from 'solid-js';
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
      title: shipName(id),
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
    <StackHorizontal gap="sm" wrap>
      <Button
        title={t`Rotate ${direction()}`}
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
      <Show when={!props.locked && placed()}>
        <Button
          title={t`Remove`}
          intent="neutral"
          variant="ghost"
          size="md"
          onClick={props.setup.remove}
          dataSet={{ testid: `${props.testId}-remove` }}
        />
      </Show>
    </StackHorizontal>
  );
}

function SetupFeedback(props: {
  setup: SetupController;
  testId: string;
}): JSX.Element {
  return (
    <Show
      when={props.setup.refusal()}
      fallback={
        <P variant="caption" testId={`${props.testId}-guidance`}>
          {props.setup.instruction()}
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
          {reason()} {t`Choose another bow cell or rotate, then try again.`}
        </P>
      )}
    </Show>
  );
}

function SetupStatus(props: {
  setup: SetupController;
  locked: boolean;
  statusId: string;
  testId: string;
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

function SetupOverview(props: {
  setup: SetupController;
  enlarged: boolean;
  locked: boolean;
  statusId: string;
  testId: string;
}): JSX.Element {
  return (
    <BattleshipNavigableGrid
      fitLabel={t`Fit board`}
      passive={props.enlarged}
      pickup={props.setup.pickup}
      battleshipSurface="fleet"
      label={t`Your waters`}
      testId={`${props.testId}-grid`}
      cellTestId={(cell) => `${props.testId}-cell-${cell}`}
      columnLabels={COLUMN_LABELS}
      rowLabels={ROW_LABELS}
      cells={props.setup.cells()}
      describedBy={props.locked ? undefined : props.statusId}
      onActivate={props.enlarged ? undefined : props.setup.place}
      onPreview={props.setup.preview}
      onCellKey={props.setup.rotateKey}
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

/** Responsive starts enlarged on a phone; an explicit placement is kept as given. */
function createEnlargedState(
  initial: 'responsive' | 'full' | 'enlarged' | undefined
): Signal<boolean> {
  const phone = createMediaQuery('(max-width: 639px)');
  return createSignal(
    untrack(
      () =>
        initial === 'enlarged' ||
        ((initial ?? 'responsive') === 'responsive' && phone())
    )
  );
}

/** The placement layout: the status, the choices, the commands and the board. */
function SetupLayout(props: {
  setup: SetupController;
  locked: boolean;
  testId: string;
  initialPlacement?: 'responsive' | 'full' | 'enlarged' | undefined;
}): JSX.Element {
  const statusId = createUniqueId();
  const [enlarged, setEnlarged] = createEnlargedState(props.initialPlacement);
  return (
    <SetupPrecision
      setup={props.setup}
      locked={props.locked}
      testId={props.testId}
      open={enlarged()}
      onOpenChange={setEnlarged}
      progress={
        <SetupStatus
          setup={props.setup}
          locked={props.locked}
          statusId={statusId}
          testId={props.testId}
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
        <Show when={!props.locked}>
          <SetupCommands
            setup={props.setup}
            locked={props.locked}
            testId={props.testId}
          />
        </Show>
      }
      feedback={
        <Show when={!props.locked}>
          <SetupFeedback setup={props.setup} testId={props.testId} />
        </Show>
      }
      overview={
        <SetupOverview
          setup={props.setup}
          enlarged={enlarged()}
          locked={props.locked}
          statusId={statusId}
          testId={props.testId}
        />
      }
    />
  );
}

export function BattleshipSetupBoard(
  props: GameSetupBoardProps & {
    /** Responsive starts enlarged below 640px; an explicit choice lasts until unmount. */
    initialPlacement?: 'responsive' | 'full' | 'enlarged';
  }
): JSX.Element {
  const setup = createSetupController(props);
  return (
    <StackVertical gap="md" padding="md" align="center" testId={props.testId}>
      <Show when={props.locked}>
        <Notice dataSet={{ testid: `${props.testId}-locked` }}>
          {t`Your fleet is locked in and can no longer change.`}
        </Notice>
      </Show>
      <SetupLayout
        setup={setup}
        locked={props.locked}
        testId={props.testId}
        initialPlacement={props.initialPlacement}
      />
    </StackVertical>
  );
}
